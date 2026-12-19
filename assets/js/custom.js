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

  function isVector (img) {
    return /\.svg([?#]|$)/i.test(img.currentSrc || img.src)
  }

  function isZoomable (img) {
    if (img.closest("a")) return false // linked images keep their link
    // SVGs scale without loss, so they're always worth enlarging
    if (isVector(img)) return true
    if (!img.complete || !img.naturalWidth) return false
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
    // Vectors are scaled up to fit the viewport, keeping their aspect ratio
    var vector = isVector(img)
    dialogImg.classList.toggle("vector", vector)
    if (vector && img.clientWidth && img.clientHeight) {
      dialogImg.style.setProperty("--ar", img.clientWidth / img.clientHeight)
    }
    document.documentElement.classList.add("lightbox-open")
    dialog.showModal()
  }

  document.addEventListener("click", function (evt) {
    var img = evt.target.closest && evt.target.closest(".post-content img")
    if (!img || !isZoomable(img)) return
    evt.preventDefault()
    // In a crossfade sequence, the click lands on the top frame even while it's
    // transparent: open whichever frame is actually showing.
    var seq = img.closest(".crossfade")
    if (seq) {
      var frames = Array.prototype.slice.call(seq.querySelectorAll("img"))
      img = frames.reverse().find(function (f) {
        return parseFloat(getComputedStyle(f).opacity) > 0.5
      }) || img
    }
    open(img)
  })

  window.addEventListener("load", refresh)
  window.addEventListener("resize", refresh)
})();
