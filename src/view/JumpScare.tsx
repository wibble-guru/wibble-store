import { createPortal } from "preact/compat";
import wideUrl from "../assets/fx/jumpscare.webp";
import tallUrl from "../assets/fx/jumpscare-tall.webp";
import "./cctv-scare.css";
import { preloadImage } from "./preloadImage";

// 뜨는 순간에 그림이 비어 있으면 안 되므로 미리 받아 둔다
const faceUrl = () => (matchMedia("(orientation: portrait)").matches ? tallUrl : wideUrl);
preloadImage(faceUrl(), "low");

/** 얼굴이 모니터를 뚫고 화면 전체를 덮는다. 박자는 cctv-scare.css의 jumpscare-in (CctvMonitor의 소리와 맞춤) */
export function JumpScare() {
  return createPortal(
    <div className="jumpscare" aria-hidden="true">
      <div className="jumpscare-face" style={{ backgroundImage: `url(${faceUrl()})` }} />
    </div>,
    document.body,
  );
}
