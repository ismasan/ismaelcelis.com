---
draft: false
title: "Boundaries emerge from communication"
date: 2026-12-19T10:10:00Z
authors: ["Ismael Celis"]
tags: ["architecture", "eventsourcing"]
summary: "Building an event-sourced bookmarks app, and using message direction and ownership to untangle its boundaries into a pure state machine driven by service reactors."
images: ["/images/2026/boundaries/current-design-social.png"]
featuredImage: "/images/2026/boundaries/current-design.webp"
---

I've been exploring how [Event Sourcing](/tags/eventsourcing/) can help design systems where boundaries are easier to redraw, and coupling easier to define and understand. In software design, boundaries are one of the hardest things to get right, and costlier to fix when you get wrong.

Event Sourcing essentially gives you [a flat messaging protocol](/posts/2025-04-give-it-time/) for components to talk to each other ("that's event-driven architecture, not Event Sourcing!" I hear the purists scream). This is not Event Sourcing's purpose (it is essentially just a state management pattern), but as a data paradigm it also happens to have the messaging model built-in: the ordered log.

So, I continue to build lots of small apps to try different ideas, find where the friction is, and feed those learnings back into [my libraries](/posts/2026-05-wip/).

### The app

The latest app is a personal bookmarks manager, creatively called "Links". It has a browser extension so that you can quickly bookmark a URL in a sort of fire-and-forget approach.

<figure class="post-figure">
  <div class="crossfade" role="img" aria-label="The Links browser extension popup: search or save the page, then the saved link being categorised, then the finished summary with categories and topics.">
    <img src="/images/2026/boundaries/extension-1-search.png" alt="" />
    <img src="/images/2026/boundaries/extension-2-categorising.png" alt="" />
    <img src="/images/2026/boundaries/extension-3-saved.png" alt="" />
  </div>
  <figcaption>The Links browser extension: save the current page in one click, and the pipeline does the rest. The popup updates as the link is categorised and summarised.</figcaption>
</figure>

Once saved, the URL goes into an (asynchronous) pipeline where:

<ol class="steps">
  <li>The URL is scraped and the page contents saved.</li>
  <li>A screenshot of the page is taken.</li>
  <li>An LLM call summarises the page's content.</li>
  <li>Another LLM describes the page's screenshot.</li>
  <li>Another LLM uses the page and image summaries to categorise the link.</li>
  <li>The summary is turned into embeddings, and stored.</li>
  <li>A periodic task flags and prunes dead links.</li>
</ol>

This provides the automatic categorisation that I was missing in other bookmark managers. The app then can use this to support full-text-search, plus use the embeddings for richer, semantic search. 

<figure class="post-figure">
  <img src="/images/2026/boundaries/recent-links.webp" alt="Recent links" />
  <figcaption>Recently saved links, each one scraped, screenshotted, summarised and categorised automatically in the background.</figcaption>
</figure>

It also uses this information to find "related links" and build a simple force-directed graph based on content similarity (the embeddings again).

<figure class="post-figure">
  <img src="/images/2026/boundaries/similarity-graph.png" alt="similarity graph" />
  <figcaption>A force-directed graph of saved links, clustered by content similarity using their embeddings.</figcaption>
</figure>
It's pretty handy! The ease of use encourages me to bookmark pages more often, and its related links feature is already surfacing interesting old pages that I had forgotten about.

### Everything talks to everything

Anyway, it's a fairly complicated pipeline with multiple steps that can all fail, stall, retry and so on. It's also the kind of design where it's very easy to get the boundaries wrong. How coupled should the links be to the screenshotting code? How much should the LLM categoriser know about the other steps?

So I started by just winging it, and I quickly made a massive mess of things!

<figure class="post-figure">
  <img src="/images/2026/boundaries/initial-design.webp" alt="initial design" />
  <figcaption>The first attempt: components sending commands and events to each other in all directions. Everything talks to everything else.</figcaption>
</figure>

This is the kind of sloppy design where _everything talks to everything else_. My dashboard reads messaging declarations straight from the code, and it shows how messages ([commands, events, reactions](/posts/decide-evolve-react-pattern-in-ruby/)) flow in all directions. 

### Declarative flows

Before going on, this is how the stack works: my library [Sourced](https://ismasan.github.io/sourced/) lets you define "reactors" (components that consume and produce messages) with a declarative <code class="flow">input <span class="arrow">=&gt;</span> output</code> syntax.

```ruby
# A command that may produce an event
command Screenshots::Fetch => Screenshots::Fetching | nil do |ctx, cmd|
  unless ctx[:fetching]
    event(Screenshots::Fetching, payload: cmd.payload)
  end
end
```

This pattern takes many forms in the library (depending on what you want to do with the messages). The example above is a _decider_ which handles a command and emits one or more events. 

There's also _reactions_, that react to an emitted event and run some side effect.

```ruby
reaction Screenshots::Fetching => Screenshots::Record do |link, evt|
  # capture image data
  shot = screenshotter.capture(link.url)
  # store it durably
  ref = screenshots_store.put(shot.data)
  # dispatch a command to record the fact
  dispatch Screenshots::Record,
    link_id: link.id,
    ref:,
    width: shot.width,
    height: shot.height
end
```

And [Machines](https://ismasan.github.io/sourced/#machines), which are fully specced-out Statecharts (composable state machines) that declare entire flows and state transitions.

```ruby
# Commands handled in the `saved` state
state Saved do
  command(SaveLink => LinkResaved) do |link, cmd|
    event LinkResaved, cmd.payload.to_h.slice(:source, :note)
  end

  # Your corrections.
  command(AddCategory => CategoryAdded) { |link, cmd| # ... }
  command(RemoveCategory => CategoryRemoved) { |link, cmd| # ... }

  command(DeleteLink => LinkDeleted) { |link, cmd| # etc }
  command PurgeDeadLink => LinkPurged | LinkDeleted { |link, cmd| # etc }
end
```

All of these APIs expose the same basic Reactor interface, which tells the runtime about what messages are handled, and what messages are produced as a result. The idea is that a codebase written this way can [describe the flow of information](/posts/2026-10-welcome-to-the-machine/) - A.K.A. the architecture - statically. This is how those diagrams are generated.

### Who owns the conversation?

So anyway, declarative APIs are one thing, but they don't stop me from making a mess, as above. What they do help with is in visualising the mess early on, so that I get a chance to course-correct. The first issue that stands out is about _ownership_. If all components are sending commands to most other components (and back), who owns the communication? A saved link sends a command to the screenshots component, to start capturing the image, which then sends a command back to the link to record the resulting image data. Commands are, by definition, owned by the _receiver_. 

So the <code class="flow">link <span class="arrow">↔</span> screenshot</code> communication is owned by both ends. That's tight coupling!

The other issue is that side effects (fetching a page, capturing a screenshot) are intertwined with the workflow definition. For a link to go from _saved_ to _categorised_ the code needs to go through a bunch of intermediate IO operations, each with its own states and failure modes.

### Following the arrows

So I start isolating different concerns into their own groups, and thinking a bit harder about what messages really need to cross those boundaries.

<figure class="post-figure">
  <img src="/images/2026/boundaries/isolating-concerns.webp" alt="isolating concerns" />
  <figcaption>Grouping concerns into their own components, and paying closer attention to which messages need to cross each boundary.</figcaption>
</figure>

At the same time I'm adding new features. So I really want to come up with heuristics that let me reason about this more generally.

The arrows tell me about direction and ownership. Events, in <code class="msg-event">orange</code>, are owned by the producer (the producer defines which events it emits). Commands, in <code class="msg-command">blue</code>, are owned by the consumer (the consumer defines which commands it accepts). 
When `Products` reacts to `Link`'s <code class="msg-event">ProductType::Wanted</code> event, and `Products` sends a <code class="msg-command">RecordProductType</code> command back to `Links`, the ownership flows in a single direction: `Links` defines and owns both types of messages. This means that `Links` is the boss here. `Products` and the rest can be thought of as services that assist in driving links through their lifecycle.

<figure class="post-figure">
  <img src="/images/2026/boundaries/products-links-messages.webp" alt="Products and Links components: Products sends RecordProductType and RecordProductTypeFailure commands to Links, and reacts to the Deleted, None and ProductType::Wanted events from Links" />
</figure>

Another way of looking at this is, only `Links` is indispensable. Anything that can react to its events, and send commands back to it, can be swapped in. For example, the entire `Products` component (which detects when a URL points to an ecommerce product) could be implemented as a bunch of forms populated by a human, or delegated to a third-party service. The uni-directional message ownership means that the core domain knows nothing about how products are classified.

### Pure of heart

The design I arrived at, and one I've now used in a few other apps, is to model the "core" domain (in this case a link's lifecycle) as a "pure" state machine, in the sense that it only guides what commands can transition to what states. It can be exercised fully in memory, with no side effects.

<figure class="post-figure">
  <img src="/images/2026/boundaries/link-statechart.svg" alt="main Link machine" />
  <figcaption>The Link lifecycle as a pure state machine: it's driven entirely by commands, with no side effects or external dependencies.</figcaption>
</figure>

This machine can be fully driven by sending commands to it (<code class="msg-command">SaveLink</code>, <code class="msg-command">DeleteLink</code>, etc). It doesn't have any dependencies other than the information contained in the commands themselves.

Then, there's a bunch of "service reactors" reacting to the machine's state changes, which can then go off and talk to the outside world (capture a screenshot, scrape a webpage, call an LLM) and send a command back to the links machine with the results.

<figure class="post-figure">
  <img src="/images/2026/boundaries/current-design.webp" alt="the current design" />
  <figcaption>The current design: service reactors react to the Links machine's events, do the IO, and send commands back with the results.</figcaption>
</figure>

### Fractal architecture

Each component can still be a little world on its own, with its own internal services and communication. These are effectively self-contained [bounded contexts](https://martinfowler.com/bliki/BoundedContext.html), and here I'm generally allowing tighter coupling. But if they were to grow more complex, the same principles would apply.

<figure class="post-figure">
  <img src="/images/2026/boundaries/screenshots-service.png" alt="Inside the Screenshots component: the Screenshots::Screenshot machine, Screenshotter and Reader deciders, and Queue and VisionQueue reactors" />
  <figcaption>Inside the Screenshots component: a <code>Screenshot</code> state machine coordinates its own deciders and queue reactors to take and describe screenshots, all hidden from the rest of the system.</figcaption>
</figure>

There's still coupling to be squashed here. I'm still looking at those arrows. But I'm finding the process quite educational. I like how the messaging dependencies naturally drag the main `Links` domain into the center of the design.
