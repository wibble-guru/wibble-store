/** 휴대폰 진동 (navigator.vibrate, 지원하는 기기에서만. 막혀 있으면 조용히). 숫자 = ms, 배열 = 진동·쉼 번갈아 */
export function buzz(pattern: number | number[]) {
  try {
    // 화면을 한 번도 누르지 않았으면 브라우저가 막고 콘솔에 경고를 남기므로 부르지 않는다
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    navigator.vibrate?.(pattern);
  } catch {
    // iframe 권한 등으로 막혀 있으면 넘어간다
  }
}
