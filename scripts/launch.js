// 위블 페이지와 게임 서버 사이에서 실행권과 게임 동작을 전달한다.
(() => {
  const site = 'https://www.wibble.guru';
  const home = site + '/t/midnight-store';
  const entry = document.currentScript.dataset.entry;
  if (parent === window) {
    location.replace(home);
    return;
  }

  function fail() {
    const message = document.createElement('p');
    message.textContent = '게임을 시작할 수 없어요. 위블에서 다시 열어 주세요.';
    const link = document.createElement('a');
    link.href = home;
    link.target = '_top';
    link.textContent = '위블로 돌아가기';
    const panel = document.createElement('main');
    panel.style.cssText = 'display:grid;place-content:center;height:100dvh;padding:1rem;text-align:center;background:#f3f8ff;color:#1d2b45;font:16px/1.6 sans-serif';
    link.style.color = '#1d6fc7';
    panel.append(message, link);
    document.body.replaceChildren(panel);
  }

  function requestLaunch() {
    parent.postMessage({ type: 'wibble:launch-request' }, site);
  }

  function stop() {
    clearInterval(repeat);
    clearTimeout(timeout);
    window.removeEventListener('message', receive);
  }

  // 판 ID는 위블에서 만든다. 입력 원문과 결과 본문은 보내지 않는다.
  function report(kind, detail) {
    const { step, option, correct, resultCode, refCode } = detail ?? {};
    window.parent.postMessage({ type: 'wibble:metric', kind, step, option, correct, resultCode, refCode }, site);
  }

  function connected() {
    window.addEventListener('game:start', () => report('START'));
    for (const kind of ['step', 'answer', 'complete', 'share', 'copy']) {
      window.addEventListener('game:' + kind, (event) => report(kind.toUpperCase(), event.detail));
    }
    report('READY');
  }

  function receive(event) {
    if (event.source !== parent || event.origin !== site) return;
    const { type, ticket } = event.data || {};
    if (type !== 'wibble:launch' && type !== 'wibble:launch-error') return;
    stop();
    if (type !== 'wibble:launch' || typeof ticket !== 'string' || !/^[a-f0-9]{64}$/.test(ticket)) {
      fail();
      return;
    }

    // 지연 로딩 청크가 원래 진입 파일을 다시 import해도 같은 모듈을 사용한다.
    const source = '/assets/wibble-entry.js?ticket=' + ticket;
    const map = document.createElement('script');
    map.type = 'importmap';
    map.textContent = JSON.stringify({ imports: { [entry]: source } });
    document.head.append(map);
    import(source).then(connected).catch(fail);
  }

  const repeat = setInterval(requestLaunch, 1000);
  const timeout = setTimeout(() => { stop(); fail(); }, 20000);
  window.addEventListener('message', receive);
  requestLaunch();
})();
