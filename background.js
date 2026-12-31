// YES24는 쿠키가 없는 검색 요청을 메인 페이지로 돌려보냅니다.
// YES24에만 쿠키를 포함하고, 돌려보내진 경우 발급받은 쿠키로 한 번 더 요청합니다.
const fetchPage = async (url) => {
  if (new URL(url).hostname !== "www.yes24.com") return fetch(url);

  const options = { credentials: "include" };
  const response = await fetch(url, options);
  return response.redirected ? fetch(url, options) : response;
};

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "fetchHTML") {
    fetchPage(request.url)
      .then(response => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const finalUrl = response.url;
        return response.text().then(html => ({ html, finalUrl }));
      })
      .then(result => {
        sendResponse({ success: true, html: result.html, finalUrl: result.finalUrl });
      })
      .catch(error => {
        sendResponse({ success: false, error: error.message });
      });
    return true; 
  }
});