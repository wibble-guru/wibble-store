/** 첫 화면에서 곧 쓸 그림은 후반 장면의 예열보다 먼저 받는다 */
export function preloadImage(url: string | undefined, priority: "high" | "low") {
  if (!url) return;
  const image = new Image();
  image.fetchPriority = priority;
  image.src = url;
}
