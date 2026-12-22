const toggle = document.querySelector("#hamburger");
const menu = document.querySelector("#menu-items");
const viewer = document.querySelector("#viewer");

function setMenu(open) {
  toggle.setAttribute("aria-expanded", String(open));
}

toggle.addEventListener("click", (event) => {
  const opening = toggle.getAttribute("aria-expanded") !== "true";
  setMenu(opening);
  // Keyboard activation should reach the links even when Tab skips anchors.
  if (opening && event.detail === 0) menu.querySelector("a")?.focus();
});
menu.addEventListener("click", () => setMenu(false));
function dismissMenu(event) {
  if (!menu.contains(event.target) && !toggle.contains(event.target)) setMenu(false);
}
document.addEventListener("click", dismissMenu);
document.addEventListener("focusin", dismissMenu);
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !viewer?.open && toggle.getAttribute("aria-expanded") === "true") {
    setMenu(false);
    toggle.focus();
  }
});
// A delayed change event on entering mobile can follow the first menu click.
matchMedia("(min-width: 992px)").addEventListener("change", event => {
  if (event.matches) setMenu(false);
});

if (viewer?.showModal) {
  const links = document.querySelectorAll(".gallery-thumb");
  const photo = viewer.querySelector("img");
  const caption = viewer.querySelector("[aria-live]");
  let current = 0;

  function show(index) {
    current = (index + links.length) % links.length;
    const link = links[current];
    photo.src = link.href;
    caption.textContent = (current + 1) + " / " + links.length + " — " + link.querySelector("img").alt;
  }

  links.forEach((link, index) => {
    link.setAttribute("aria-haspopup", "dialog");
    link.addEventListener("click", (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      show(index);
      viewer.showModal();
    });
  });

  viewer.querySelector("#close-viewer").addEventListener("click", () => viewer.close());
  viewer.querySelector("#previous").addEventListener("click", () => show(current - 1));
  viewer.querySelector("#next").addEventListener("click", () => show(current + 1));
  viewer.addEventListener("click", (event) => {
    if (event.target === viewer) viewer.close();
  });
  viewer.addEventListener("keydown", (event) => {
    if (event.key === "ArrowLeft") show(current - 1);
    if (event.key === "ArrowRight") show(current + 1);
  });
}
