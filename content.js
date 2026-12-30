const extractISBN = (text) => text.replace(/-/g, "").match(/\d{13}|\d{9}[\dXx]/)?.[0] || null;

const SITE_CONFIG = {
  kyobo: {
    name: "교보문고",
    urlPatterns: ["*://product.kyobobook.co.kr/detail/*"],
    searchUrl: (isbn) => `https://search.kyobobook.co.kr/search?keyword=${isbn}`,
    getISBN: () => {
      const jsonLd = document.querySelector('script[type="application/ld+json"]');
      if (jsonLd) {
        try {
          const data = JSON.parse(jsonLd.innerText);
          const product = Array.isArray(data) ? data.find(item => item.isbn) : data;
          const isbn = product?.isbn || product?.["@graph"]?.find(it => it.isbn)?.isbn;
          // "9781846275975 ( 1846275970 )"처럼 두 값이 함께 오는 경우 첫 번째만 사용
          if (isbn) return extractISBN(isbn);
        } catch (e) {
          console.error("BookReview Scouter: JSON-LD parsing error.", e);
        }
      }
      const isbnMeta = document.querySelector('meta[property="books:isbn"]')?.content;
      return isbnMeta ? extractISBN(isbnMeta) : null;
    },
    getInjectionPoint: () => {
      return document.querySelector("#klover-review-info");
    },
    parseSearchPage: (html, searchUrl) => {
      const doc = new DOMParser().parseFromString(html, "text/html");
      const firstResult = doc.querySelector(".prod_item");
      if (!firstResult) return { count: "0", rating: "0", detailUrl: searchUrl };
      
      const rating = firstResult.querySelector(".review_klover_box > .review_klover_text ")?.innerText.trim() || "0";
      const count = firstResult.querySelector(".review_klover_box > .review_desc")?.innerText.replace(/[^0-9]/g, "") || "0";
      const detailUrl = firstResult.querySelector("a.prod_info")?.href || searchUrl;
      return { count, rating, detailUrl };
    }
  },
  yes24: {
    name: "YES24",
    urlPatterns: ["*://www.yes24.com/product/goods/*"],
    searchUrl: (isbn) => `https://www.yes24.com/product/search?domain=book&query=${isbn}`,
    getISBN: () => {
      // 1. Try JSON-LD
      try {
        const jsonLd = document.querySelector('script[type="application/ld+json"]');
        if (jsonLd) {
          const data = JSON.parse(jsonLd.innerText);
          if (data.isbn) {
            const isbn = data.isbn.replace(/[^0-9]/g, "");
            if (isbn) return isbn;
          }
        }
      } catch (e) {}

      // 2. Try meta tags (og:barcode seems to be used by yes24)
      try {
        const metaIsbn = document.querySelector('meta[property="og:barcode"]')?.content;
        if (metaIsbn) {
            const isbn = metaIsbn.replace(/[^0-9]/g, "");
            if (isbn) return isbn;
        }
      } catch (e) {}

      // 3. Fallback to searching the table
      try {
        const ths = Array.from(document.querySelectorAll("#infoset_specific th"));
        const isbnTh = ths.find(th => th.innerText.trim().includes("ISBN"));
        if (isbnTh) {
          const td = isbnTh.nextElementSibling;
          if (td) {
            const isbn = td.innerText.match(/\d{10,13}/)?.[0];
            if (isbn) return isbn;
          }
        }
      } catch (e) {}

      return null;
    },
    getInjectionPoint: () => {
      return document.querySelector("#yDetailTopWrap > div.topColRgt > div.gd_infoTop > span.gd_ratingArea");
    },
    parseSearchPage: (html, searchUrl) => {
      const doc = new DOMParser().parseFromString(html, "text/html");
      const hasNoResult = doc.querySelector(".sch_rslt_list")?.innerText.includes("검색결과가 없습니다.");
      if (hasNoResult) return { count: "0", rating: "0", detailUrl: searchUrl };

      const firstResult = doc.querySelector("#yesSchList li:first-child");
      if (!firstResult) return { count: "0", rating: "0", detailUrl: searchUrl };

      const rating = firstResult.querySelector(".rating_grade em")?.innerText.trim() || "0";
      const countText = firstResult.querySelector(".info_rating .txC_blue")?.innerText || "";
      const count = countText.replace(/[^0-9]/g, "") || "0";
      const detailUrl = "https://www.yes24.com" + (firstResult.querySelector(".gd_name")?.getAttribute("href") || "");
      
      return { count, rating, detailUrl };
    }
  },
  aladin: {
    name: "알라딘",
    urlPatterns: ["*://www.aladin.co.kr/shop/wproduct.aspx*", "*://www.aladin.co.kr/shop/*/wuseditemall.aspx*"],
    searchUrl: (isbn) => `https://www.aladin.co.kr/search/wsearchresult.aspx?SearchTarget=Book&SearchWord=${isbn}`,
    // 품절 도서 등은 알라딘 검색에 나오지 않을 수 있어, 검색 결과가 없으면 새 상품 페이지를 직접 조회합니다.
    // 중고 페이지에서는 같은 ISBN의 다른 판본이 열리지 않도록 새 상품의 ItemId를 사용합니다.
    fallbackUrl: (isbn) => {
      const base = "https://www.aladin.co.kr/shop/wproduct.aspx";
      const usedPageType = SITE_CONFIG.aladin.getUsedPageType?.();
      let itemId = null;
      if (usedPageType === "usedList") {
        itemId = new URLSearchParams(window.location.search).get("ItemId");
      } else if (usedPageType === "usedItem") {
        const link = document.querySelector('.Ere_prod_bookwrap .Ritem a[href*="wproduct.aspx?ItemId="]');
        itemId = link ? new URL(link.href).searchParams.get("ItemId") : null;
      }
      return itemId ? `${base}?ItemId=${itemId}` : `${base}?ISBN=${isbn}`;
    },
    parseProductPage: (html, productUrl) => {
      const doc = new DOMParser().parseFromString(html, "text/html");
      for (const script of doc.querySelectorAll('script[type="application/ld+json"]')) {
        // JSON-LD에 제어 문자가 섞여 파싱에 실패할 수 있어 필요한 값만 추출합니다.
        const block = script.textContent.match(/"aggregateRating"\s*:\s*\{[^}]*\}/)?.[0];
        if (!block) continue;
        const rating = block.match(/"ratingValue"\s*:\s*"?([\d.]+)/)?.[1] || "0";
        const count = block.match(/"reviewCount"\s*:\s*"?(\d+)/)?.[1] || "0";
        const detailUrl = doc.querySelector('meta[property="og:url"]')?.content || productUrl;
        return { count, rating, detailUrl };
      }
      return null;
    },
    // 품절 도서 등은 알라딘 검색에 나오지 않을 수 있어, 검색 결과가 없으면 새 상품 페이지를 직접 조회합니다.
    // 중고 페이지에서는 같은 ISBN의 다른 판본이 열리지 않도록 새 상품의 ItemId를 사용합니다.
    fallbackUrl: (isbn) => {
      const base = "https://www.aladin.co.kr/shop/wproduct.aspx";
      const usedPageType = SITE_CONFIG.aladin.getUsedPageType?.();
      let itemId = null;
      if (usedPageType === "usedList") {
        itemId = new URLSearchParams(window.location.search).get("ItemId");
      } else if (usedPageType === "usedItem") {
        const link = document.querySelector('.Ere_prod_bookwrap .Ritem a[href*="wproduct.aspx?ItemId="]');
        itemId = link ? new URL(link.href).searchParams.get("ItemId") : null;
      }
      return itemId ? `${base}?ItemId=${itemId}` : `${base}?ISBN=${isbn}`;
    },
    parseProductPage: (html, productUrl) => {
      const doc = new DOMParser().parseFromString(html, "text/html");
      for (const script of doc.querySelectorAll('script[type="application/ld+json"]')) {
        // JSON-LD에 제어 문자가 섞여 파싱에 실패할 수 있어 필요한 값만 추출합니다.
        const block = script.textContent.match(/"aggregateRating"\s*:\s*\{[^}]*\}/)?.[0];
        if (!block) continue;
        const rating = block.match(/"ratingValue"\s*:\s*"?([\d.]+)/)?.[1] || "0";
        const count = block.match(/"reviewCount"\s*:\s*"?(\d+)/)?.[1] || "0";
        const detailUrl = doc.querySelector('meta[property="og:url"]')?.content || productUrl;
        return { count, rating, detailUrl };
      }
      return null;
    },
    // "usedList": 중고 상품 목록, "usedItem": 중고 상품 상세(제목이 "[중고]"로 시작), null: 새 상품
    getUsedPageType: () => {
      if (/\/wuseditemall\.aspx/i.test(window.location.pathname)) return "usedList";
      return document.querySelector(".Ere_bo_title")?.textContent.trim().startsWith("[중고]") ? "usedItem" : null;
    },
    getISBN: () => {
      // 온라인중고 페이지의 메타 태그에는 ISBN이 없어, 제목 옆 검색 링크에서 가져옵니다.
      if (SITE_CONFIG.aladin.getUsedPageType()) {
        const link = document.querySelector(".Ere_bo_title")?.parentElement.querySelector('a[href*="SearchWord="]');
        const word = link ? new URL(link.href).searchParams.get("SearchWord") : "";
        return /^(97[89]\d{10}|\d{9}[\dXx])$/.test(word) ? word : null;
      }

      // 1. Try JSON-LD
      try {
        const jsonLdElement = document.querySelector('script[type="application/ld+json"]');
        if (jsonLdElement) {
          const jsonLd = JSON.parse(jsonLdElement.innerText);
          const graph = jsonLd['@graph'] || [jsonLd];
          for (const item of graph) {
            if ((item['@type'] === 'Book' || item['@type'] === 'Product') && item.isbn) {
              const isbn = item.isbn.replace(/[^0-9]/g, "");
              if (isbn) return isbn;
            }
          }
        }
      } catch (e) {
        console.warn("BookReview Scouter: Could not parse JSON-LD on Aladin.", e);
      }
      
      // 2. Try meta tags
      try {
          let metaIsbn = document.querySelector('meta[property="books:isbn"]')?.content;
          if (!metaIsbn) {
            metaIsbn = document.querySelector('meta[property="og:barcode"]')?.content;
          }
          if (metaIsbn) {
              const isbn = metaIsbn.replace(/[^0-9]/g, "");
              if (isbn) return isbn;
          }
      } catch(e) {}

      // 3. Fallback to searching the table
      try {
        const listItems = document.querySelectorAll(".conts_info_list li");
        const isbnLi = [...listItems].find(item => item.innerText.includes("ISBN"));
        if(isbnLi) {
            const isbn = isbnLi.innerText.match(/\d{10,13}/)?.[0];
            if (isbn) return isbn;
        }
      } catch(e) { console.error("BookReview Scouter: ISBN parsing error on Aladin.", e); }

      return null;
    },
    getInjectionPoint: () => {
      // 중고 목록은 상단 도서 정보와 [전체 중고] 탭 사이에 표시합니다.
      const usedPageType = SITE_CONFIG.aladin.getUsedPageType();
      if (usedPageType === "usedList") return document.querySelector(".Ere_prod_bookwrap");
      // 중고 상품은 장바구니 담기 버튼 위에 표시합니다. 버튼이 없으면(품절 등) 책 이미지 하단에 둡니다.
      if (usedPageType === "usedItem") {
        return document.querySelector(".Ere_prod_bookwrap .Ere_btn_cart") || document.querySelector(".Ere_prod_Bcoverwrap");
      }

      // 리뷰 섹션 하단에 임시로 추가
      const reviewSection = document.querySelector("div.info_list.Ere_fs15.Ere_ht18");
      if (reviewSection) return reviewSection;
      return document.querySelector(".Ere_prod_starwrap"); // 대체 위치
    },
    parseSearchPage: (html, searchUrl) => {
      const doc = new DOMParser().parseFromString(html, "text/html");
      const firstResult = doc.querySelector(".ss_book_box");
      if (!firstResult) return { count: "0", rating: "0", detailUrl: searchUrl };

      const rating = firstResult.querySelector(".star_score")?.innerText.trim() || "0";
      
      const countEl = firstResult.querySelector(".star_score + a");
      const count = countEl ? countEl.innerText.replace(/[^0-9]/g, "") : "0";
      
      const detailUrl = firstResult.querySelector(".cover_area > a")?.href || searchUrl;

      return { count, rating, detailUrl };
    }
  }
};

const MAX_RETRIES = 20; // 삽입 위치를 찾는 최대 재시도 횟수 (1초 간격)

const main = async (retryCount = 0) => {
  const currentUrl = window.location.href;
  let currentSiteKey = null;

  for (const key in SITE_CONFIG) {
    const site = SITE_CONFIG[key];
    const isCurrentSite = site.urlPatterns.some(pattern => {
        const regex = new RegExp(pattern.replace(/\*/g, '.*?'));
        return regex.test(currentUrl);
    });
    if (isCurrentSite) {
      currentSiteKey = key;
      break;
    }
  }

  if (!currentSiteKey) {
    return;
  }

  const currentSite = SITE_CONFIG[currentSiteKey];
  const isbn = currentSite.getISBN();

  if (!isbn) {
    console.error("BookReview Scouter: ISBN not found on this page.");
    return;
  }

  const injectionPoint = currentSite.getInjectionPoint();
  if (!injectionPoint) {
    if (retryCount < MAX_RETRIES) {
      setTimeout(() => main(retryCount + 1), 1000); // 페이지 로딩 지연을 고려하여 1초 후 재시도
    } else {
      console.warn(`BookReview Scouter: Injection point not found on ${currentSite.name}.`);
    }
    return;
  }
  
  if (document.getElementById("review-bridge-container")) return;

  const container = document.createElement("div");
  container.id = "review-bridge-container";
  
  const usedPageType = currentSite.getUsedPageType?.() || null;

  // 장바구니 버튼은 그 위에, 알라딘 새 상품은 영역 안에, 나머지는 삽입 위치 바로 뒤에 추가합니다.
  if (injectionPoint.matches(".Ere_btn_cart")) {
      injectionPoint.parentNode.insertBefore(container, injectionPoint);
  } else if (currentSiteKey === 'aladin' && usedPageType !== "usedList") {
      injectionPoint.appendChild(container);
  } else {
      injectionPoint.parentNode.insertBefore(container, injectionPoint.nextSibling);
  }

  // 온라인중고 페이지는 알라딘 평점이 화면 아래에 있으므로 알라딘도 함께 표시합니다.
  if (usedPageType) container.classList.add(usedPageType === "usedList" ? "used-list" : "used-item");
  // 중고 목록에서는 상자 너비를 아래 탭에 맞춥니다.
  if (usedPageType === "usedList") {
    const tabs = document.querySelector(".Ere_usedsell_list2");
    if (tabs) container.style.width = `${tabs.offsetWidth}px`;
  }

  const sitesToFetch = Object.keys(SITE_CONFIG).filter(key => usedPageType || key !== currentSiteKey);

  for (const siteKey of sitesToFetch) {
    const siteToParse = SITE_CONFIG[siteKey];
    const searchUrl = siteToParse.searchUrl(isbn);

    // 응답 순서와 관계없이 같은 순서로 보이도록 배지 자리를 먼저 만듭니다.
    const badge = document.createElement("a");
    badge.className = 'review-badge';
    badge.textContent = `${siteToParse.name} 확인 중…`;
    container.appendChild(badge);

    const showBadge = (data) => {
      badge.textContent = "";
      badge.href = data.detailUrl;
      badge.target = "_blank";

      const count = document.createElement("strong");
      count.textContent = data.count;
      badge.append(`${siteToParse.name} 리뷰 `, count, "개");

      if (data.rating !== "0" && data.rating !== "0.0") {
        const score = document.createElement("span");
        score.className = "rating-score";
        score.textContent = `⭐ ${data.rating}`;
        badge.append(score);
      }
    };

    chrome.runtime.sendMessage({ action: "fetchHTML", url: searchUrl }, (response) => {
      if (!response?.success) {
        badge.remove();
        console.error(`BookReview Scouter: Failed to fetch from ${siteToParse.name}.`, response?.error);
        return;
      }

      const data = siteToParse.parseSearchPage(response.html, searchUrl);
      // 검색 결과가 없으면 상품 페이지를 한 번 더 확인합니다.
      const fallbackUrl = data.count === "0" && siteToParse.fallbackUrl?.(isbn);
      if (!fallbackUrl) return showBadge(data);

      chrome.runtime.sendMessage({ action: "fetchHTML", url: fallbackUrl }, (fallback) => {
        const found = fallback?.success ? siteToParse.parseProductPage(fallback.html, fallbackUrl) : null;
        showBadge(found || data);
      });
    });
  }
};

// 페이지 로딩이 완료된 후 실행되도록 지연 시간을 줍니다.
setTimeout(() => main(), 1500);
