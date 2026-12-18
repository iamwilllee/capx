const links = document.querySelectorAll(".watch, .lesson");
const film = document.querySelector(".film");
const video = film.querySelector("video");
if (film.showModal) {
  for (const watch of links)
    watch.addEventListener("click", (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
        return;
      event.preventDefault();
      if (!video.src) {
        video.poster = video.dataset.poster;
        video.src = watch.href;
      }
      film.showModal();
      video.currentTime = 0;
      video.play().catch(() => {
        if (video.error) location.assign(watch.href);
      });
    });
  film.querySelector("button").addEventListener("click", () => film.close());
  film.addEventListener("click", (event) => {
    if (event.target === film) film.close();
  });
  film.addEventListener("close", () => video.pause());
}
