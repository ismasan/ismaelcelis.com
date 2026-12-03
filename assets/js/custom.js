(function () {
  function addAnchor (heading) {
    var anchor = document.createElement("a")
    heading.classList.add("has-anchor")
    anchor.classList.add("heading-anchor")
    anchor.setAttribute("href", "#" + heading.id)
    heading.prepend(anchor)
  }

  function addAnchors (evt) {
    var headings = document.querySelectorAll("h1[id], h2[id], h3[id]")
    headings.forEach(addAnchor)
  }

  window.addEventListener("load", addAnchors)
})();

/* Image lightbox
 * Clicking an image in a post opens it in a dialog,
 * but only if the source image is noticeably bigger than how it's displayed.
 * ------------------------------------------------------------------------*/
(function () {
  // How much bigger (in CSS pixels) the source must be than its rendered size
  var MIN_EXTRA = 1.2

  var dialog, dialogImg

  function images () {
    return document.querySelectorAll(".post-content img")
  }

  function isZoomable (img) {
    if (!img.complete || !img.naturalWidth) return false
    if (img.closest("a")) return false // linked images keep their link
    return img.naturalWidth > img.clientWidth * MIN_EXTRA ||
      img.naturalHeight > img.clientHeight * MIN_EXTRA
  }

  function refresh () {
    images().forEach(function (img) {
      img.classList.toggle("zoomable", isZoomable(img))
    })
  }

  function buildDialog () {
    dialog = document.createElement("dialog")
    dialog.className = "lightbox"
    dialogImg = document.createElement("img")
    dialog.appendChild(dialogImg)
    // Any click (backdrop or image) closes it. Esc is handled natively.
    dialog.addEventListener("click", function () { dialog.close() })
    dialog.addEventListener("close", function () {
      document.documentElement.classList.remove("lightbox-open")
    })
    document.body.appendChild(dialog)
  }

  function open (img) {
    if (!dialog) buildDialog()
    dialogImg.src = img.currentSrc || img.src
    dialogImg.alt = img.alt
    document.documentElement.classList.add("lightbox-open")
    dialog.showModal()
  }

  document.addEventListener("click", function (evt) {
    var img = evt.target.closest && evt.target.closest(".post-content img")
    if (!img || !isZoomable(img)) return
    evt.preventDefault()
    open(img)
  })

  window.addEventListener("load", refresh)
  window.addEventListener("resize", refresh)
})();
