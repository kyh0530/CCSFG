import { useState, useEffect, useRef, useCallback } from "react";

/* ───────────────────────────────────────────
   김덕규 베이커리 – 홈 (메인 페이지)
   버거킹 앱 스타일 레이아웃
   ─────────────────────────────────────────── */

const COLORS = {
  bg: "#FAF7F2",
  card: "#FFFFFF",
  primary: "#8B6914",
  primaryDark: "#6B4F0E",
  primaryLight: "#F5ECD7",
  accent: "#C4943A",
  text: "#2C2416",
  textSub: "#8C7B65",
  textLight: "#B5A48E",
  border: "#EDE6D8",
  danger: "#C0392B",
  success: "#27AE60",
};

const fmt = (n) => n.toLocaleString("ko-KR");

// ── 배너 데이터 ──────────────────────────
const BANNERS = [
  { id: 1, bg: "linear-gradient(135deg, #8B6914 0%, #C4943A 100%)", emoji: "🧄", title: "마늘크림빵", sub: "명장의 시그니처가\n새로워졌습니다", badge: "BEST" },
  { id: 2, bg: "linear-gradient(135deg, #2E86AB 0%, #48B1BF 100%)", emoji: "🥐", title: "크로넷 출시", sub: "바삭한 크로와상과\n도넛의 만남", badge: "NEW" },
  { id: 3, bg: "linear-gradient(135deg, #C0392B 0%, #E74C3C 100%)", emoji: "🥥", title: "코코넛밀크번", sub: "부드러운 코코넛 필링\n한정 수량 판매", badge: "HOT" },
  { id: 4, bg: "linear-gradient(135deg, #6B4F0E 0%, #8B6914 100%)", emoji: "🍪", title: "쿠키 세트 할인", sub: "2+1 이벤트\n4월 한정", badge: "EVENT" },
];

// ── 쿠폰 데이터 ──────────────────────────
const COUPONS = [
  { id: 1, name: "마늘크림빵+아메리카노", original: 8000, price: 6500, discount: 19, expire: "2026.04.30", tag: "세트" },
  { id: 2, name: "쿠키 3종 골라담기", original: 21000, price: 17500, discount: 17, expire: "2026.04.15", tag: "인기" },
  { id: 3, name: "케이크 1호 예약할인", original: 28000, price: 23000, discount: 18, expire: "2026.04.20", tag: "예약" },
  { id: 4, name: "소금빵 5개 묶음", original: 15000, price: 12000, discount: 20, expire: "2026.04.10", tag: "위클리" },
];

// ── 인기 메뉴 ──────────────────────────
const POPULAR = [
  { id: 1, name: "마늘크림빵", price: 3500, desc: "명장의 대표 시그니처", badge: "BEST", emoji: "🧄" },
  { id: 2, name: "코코넛밀크번", price: 3800, desc: "부드러운 코코넛 밀크 필링", badge: "BEST", emoji: "🥥" },
  { id: 3, name: "크로넷", price: 4200, desc: "바삭한 크로와상 도넛", badge: "NEW", emoji: "🥐" },
  { id: 4, name: "코코넛쿠키", price: 7000, desc: "고소한 코코넛 듬뿍", badge: "인기", emoji: "🥥" },
  { id: 5, name: "소금빵", price: 3000, desc: "겉바속촉 버터 소금빵", emoji: "🧈" },
  { id: 6, name: "생크림 케이크", price: 28000, desc: "부드러운 생크림 1호", emoji: "🎂" },
];

// ── 빠른 카테고리 ──────────────────────
const QUICK_CATS = [
  { id: "signature", name: "시그니처", emoji: "★" },
  { id: "bread", name: "빵", emoji: "🍞" },
  { id: "cookie", name: "쿠키", emoji: "🍪" },
  { id: "cake", name: "케이크", emoji: "🎂" },
  { id: "beverage", name: "음료", emoji: "☕" },
  { id: "set", name: "세트", emoji: "🎁" },
];

// ── 스타일 ──────────────────────────────
const globalCSS = `
@import url('https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css');
* { margin:0; padding:0; box-sizing:border-box; }
html { font-size:16px; }
body { font-family:'Pretendard Variable',Pretendard,-apple-system,BlinkMacSystemFont,sans-serif; background:${COLORS.bg}; }
::-webkit-scrollbar { width:0; height:0; }
input,textarea,select,button { font-family:inherit; }
@keyframes fadeIn { from{opacity:0;transform:translateY(12px)} to{opacity:1;transform:translateY(0)} }
@keyframes slideIn { from{opacity:0;transform:translateX(30px)} to{opacity:1;transform:translateX(0)} }
@keyframes bannerZoom { from{transform:scale(1.05)} to{transform:scale(1)} }
`;

// ═══════════════════════════════════════════
//  컴포넌트: 상단 헤더
// ═══════════════════════════════════════════
function TopBar({ onCartClick }) {
  return (
    <div style={{
      position: "sticky", top: 0, zIndex: 100,
      background: COLORS.bg,
      padding: "0 16px", height: 56, display: "flex", alignItems: "center", justifyContent: "space-between",
      borderBottom: `1px solid ${COLORS.border}`,
    }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flex: 1, minWidth: 0 }}>
        <span style={{ fontSize: 11, color: COLORS.textLight }}>📍</span>
        <span style={{ fontSize: 13, fontWeight: 600, color: COLORS.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          경남 김해시 구지로 20
        </span>
        <span style={{ fontSize: 10, color: COLORS.textLight }}>▼</span>
      </div>
      <div style={{ display: "flex", gap: 4 }}>
        <button type="button" style={{
          width: 40, height: 40, borderRadius: 12, border: "none", background: "transparent",
          fontSize: 20, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center",
          position: "relative",
        }}>
          🔔
          <span style={{
            position: "absolute", top: 6, right: 6, width: 8, height: 8,
            borderRadius: 4, background: COLORS.danger,
          }} />
        </button>
        <button type="button" onClick={onCartClick} style={{
          width: 40, height: 40, borderRadius: 12, border: "none", background: "transparent",
          fontSize: 20, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center",
        }}>🛒</button>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════
//  컴포넌트: 배너 캐러셀
// ═══════════════════════════════════════════
function BannerCarousel() {
  const [idx, setIdx] = useState(0);
  const timerRef = useRef(null);

  const startTimer = useCallback(() => {
    timerRef.current = setInterval(() => setIdx(p => (p + 1) % BANNERS.length), 4000);
  }, []);

  useEffect(() => {
    startTimer();
    return () => clearInterval(timerRef.current);
  }, [startTimer]);

  const goTo = (i) => {
    clearInterval(timerRef.current);
    setIdx(i);
    startTimer();
  };

  const b = BANNERS[idx];
  return (
    <div style={{ position: "relative", margin: "0", overflow: "hidden" }}>
      <div key={b.id} style={{
        background: b.bg, padding: "28px 24px", minHeight: 200,
        display: "flex", alignItems: "center", justifyContent: "space-between",
        animation: "bannerZoom 0.5s ease",
      }}>
        <div style={{ flex: 1 }}>
          {b.badge && (
            <span style={{
              display: "inline-block", background: "rgba(255,255,255,0.25)", color: "#fff",
              fontSize: 11, fontWeight: 800, padding: "3px 10px", borderRadius: 20, marginBottom: 10,
              letterSpacing: 0.5,
            }}>{b.badge}</span>
          )}
          <div style={{ fontSize: 26, fontWeight: 900, color: "#fff", letterSpacing: -0.5, lineHeight: 1.2 }}>
            {b.title}
          </div>
          <div style={{ fontSize: 14, color: "rgba(255,255,255,0.85)", marginTop: 8, lineHeight: 1.5, fontWeight: 500, whiteSpace: "pre-line" }}>
            {b.sub}
          </div>
        </div>
        <div style={{ fontSize: 80, filter: "drop-shadow(0 4px 12px rgba(0,0,0,0.15))" }}>
          {b.emoji}
        </div>
      </div>
      {/* 인디케이터 + 페이지 번호 */}
      <div style={{
        position: "absolute", bottom: 12, right: 16,
        background: "rgba(0,0,0,0.4)", borderRadius: 12, padding: "3px 10px",
        display: "flex", alignItems: "center", gap: 6,
      }}>
        <span style={{ color: "#fff", fontSize: 12, fontWeight: 700 }}>{idx + 1}</span>
        <span style={{ color: "rgba(255,255,255,0.5)", fontSize: 12 }}>/</span>
        <span style={{ color: "rgba(255,255,255,0.5)", fontSize: 12 }}>{BANNERS.length}</span>
        <span style={{ color: "rgba(255,255,255,0.5)", fontSize: 14, marginLeft: 2, cursor: "pointer" }}>☰</span>
      </div>
      {/* 도트 */}
      <div style={{
        position: "absolute", bottom: 12, left: "50%", transform: "translateX(-50%)",
        display: "flex", gap: 6,
      }}>
        {BANNERS.map((_, i) => (
          <button type="button" key={i} onClick={() => goTo(i)} style={{
            width: idx === i ? 18 : 6, height: 6, borderRadius: 3, border: "none", cursor: "pointer",
            background: idx === i ? "#fff" : "rgba(255,255,255,0.4)",
            transition: "all 0.3s",
          }} />
        ))}
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════
//  컴포넌트: 빠른 카테고리 (원형 아이콘)
// ═══════════════════════════════════════════
function QuickCategory({ onNavigate }) {
  return (
    <div style={{
      display: "grid", gridTemplateColumns: "repeat(6, 1fr)", gap: 4,
      padding: "18px 16px 14px",
    }}>
      {QUICK_CATS.map(c => (
        <button type="button" key={c.id} onClick={() => onNavigate("order", c.id)} style={{
          display: "flex", flexDirection: "column", alignItems: "center", gap: 6,
          background: "none", border: "none", cursor: "pointer",
        }}>
          <div style={{
            width: 52, height: 52, borderRadius: 16, background: COLORS.primaryLight,
            display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: 24, boxShadow: "0 1px 4px rgba(139,105,20,0.08)",
            transition: "transform 0.2s",
          }}>{c.emoji}</div>
          <span style={{ fontSize: 11, fontWeight: 600, color: COLORS.text }}>{c.name}</span>
        </button>
      ))}
    </div>
  );
}

// ═══════════════════════════════════════════
//  컴포넌트: 섹션 헤더
// ═══════════════════════════════════════════
function SectionHeader({ title, onMore }) {
  return (
    <div style={{
      display: "flex", justifyContent: "space-between", alignItems: "center",
      padding: "20px 16px 10px",
    }}>
      <span style={{ fontSize: 18, fontWeight: 800, color: COLORS.text, letterSpacing: -0.3 }}>{title}</span>
      {onMore && (
        <button type="button" onClick={onMore} style={{
          background: "none", border: "none", fontSize: 13, color: COLORS.textSub,
          cursor: "pointer", fontWeight: 500,
        }}>더보기</button>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════
//  컴포넌트: 쿠폰 카드 (가로 스크롤)
// ═══════════════════════════════════════════
function CouponSection() {
  return (
    <div>
      <SectionHeader title="할인쿠폰" onMore={() => {}} />
      <div style={{
        display: "flex", gap: 10, padding: "0 16px 16px", overflowX: "auto",
      }}>
        {COUPONS.map((c, i) => (
          <div key={c.id} style={{
            flexShrink: 0, width: 200, background: COLORS.card, borderRadius: 16,
            overflow: "hidden", border: `1px solid ${COLORS.border}`,
            boxShadow: "0 1px 6px rgba(44,36,22,0.06)",
            animation: `slideIn 0.4s ease ${i * 0.08}s both`,
          }}>
            {/* 상단: 쿠폰 태그 + 아이콘 */}
            <div style={{
              background: COLORS.primaryLight, padding: "14px 14px 12px",
              display: "flex", alignItems: "center", gap: 8,
            }}>
              <div style={{
                width: 28, height: 28, borderRadius: 14, background: COLORS.primary,
                display: "flex", alignItems: "center", justifyContent: "center",
                fontSize: 12, color: "#fff", fontWeight: 800,
              }}>W</div>
              <span style={{ fontSize: 12, fontWeight: 700, color: COLORS.primary }}>{c.tag}</span>
            </div>
            {/* 쿠폰명 */}
            <div style={{ padding: "12px 14px" }}>
              <div style={{ fontSize: 14, fontWeight: 700, color: COLORS.text, lineHeight: 1.3, minHeight: 38 }}>{c.name}</div>
              <div style={{ fontSize: 11, color: COLORS.textLight, marginTop: 4 }}>{c.expire} 까지</div>
            </div>
            {/* 가격 */}
            <div style={{
              padding: "10px 14px 14px", borderTop: `1px dashed ${COLORS.border}`,
            }}>
              <span style={{ fontSize: 12, color: COLORS.textLight, textDecoration: "line-through", marginRight: 6 }}>{fmt(c.original)}</span>
              <span style={{ fontSize: 17, fontWeight: 800, color: COLORS.text }}>{fmt(c.price)}원</span>
              <div style={{ fontSize: 13, fontWeight: 700, color: COLORS.danger, marginTop: 2 }}>{c.discount}% 할인</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════
//  컴포넌트: 인기 메뉴 세로 리스트
// ═══════════════════════════════════════════
function PopularMenu({ onNavigate }) {
  return (
    <div>
      <SectionHeader title="인기메뉴" onMore={() => onNavigate("order")} />
      <div style={{ padding: "0 16px", display: "flex", flexDirection: "column", gap: 10 }}>
        {POPULAR.map((item, i) => (
          <div key={item.id} onClick={() => onNavigate("order")} style={{
            display: "flex", gap: 14, alignItems: "center",
            background: COLORS.card, borderRadius: 16, padding: 14,
            border: `1px solid ${COLORS.border}`,
            boxShadow: "0 1px 4px rgba(44,36,22,0.05)",
            cursor: "pointer", transition: "transform 0.15s",
            animation: `fadeIn 0.4s ease ${i * 0.06}s both`,
          }}>
            {/* 순위 */}
            <div style={{
              width: 24, fontSize: 16, fontWeight: 900, color: i < 3 ? COLORS.primary : COLORS.textLight,
              textAlign: "center", flexShrink: 0,
            }}>{i + 1}</div>
            {/* 이미지 */}
            <div style={{
              width: 64, height: 64, borderRadius: 14, flexShrink: 0,
              background: COLORS.primaryLight, display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: 32, position: "relative",
            }}>
              {item.emoji}
              {item.badge && (
                <span style={{
                  position: "absolute", top: -4, left: -4, fontSize: 8, fontWeight: 800, color: "#fff",
                  background: item.badge === "BEST" ? COLORS.danger : item.badge === "NEW" ? "#2E86AB" : COLORS.accent,
                  padding: "2px 5px", borderRadius: 5, letterSpacing: 0.3,
                }}>{item.badge}</span>
              )}
            </div>
            {/* 정보 */}
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 15, fontWeight: 700, color: COLORS.text }}>{item.name}</div>
              <div style={{ fontSize: 12, color: COLORS.textSub, marginTop: 2 }}>{item.desc}</div>
              <div style={{ fontSize: 15, fontWeight: 800, color: COLORS.primary, marginTop: 4 }}>{fmt(item.price)}원</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════
//  컴포넌트: 멤버십 카드
// ═══════════════════════════════════════════
function MembershipCard() {
  return (
    <div style={{ padding: "4px 16px 16px" }}>
      <SectionHeader title="나의 멤버십" onMore={() => {}} />
      <div style={{
        background: `linear-gradient(135deg, ${COLORS.primary} 0%, ${COLORS.primaryDark} 100%)`,
        borderRadius: 18, padding: "20px 22px", color: "#fff",
        boxShadow: "0 4px 16px rgba(107,79,14,0.3)",
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
          <div style={{
            width: 36, height: 36, borderRadius: 18, background: "rgba(255,255,255,0.2)",
            display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: 14, fontWeight: 900,
          }}>W</div>
          <div>
            <span style={{ fontSize: 18, fontWeight: 800 }}>KDK BAKERY</span>
            <span style={{ fontSize: 14, fontWeight: 500, marginLeft: 8, opacity: 0.9 }}>고객님</span>
          </div>
        </div>
        <div style={{ fontSize: 13, fontWeight: 700, opacity: 0.9, letterSpacing: 0.5 }}>
          WELCOME 등급
        </div>
        <div style={{
          marginTop: 12, background: "rgba(255,255,255,0.15)", borderRadius: 10, padding: "10px 14px",
          display: "flex", justifyContent: "space-between", alignItems: "center",
        }}>
          <span style={{ fontSize: 12, opacity: 0.8 }}>적립 포인트</span>
          <span style={{ fontSize: 16, fontWeight: 800 }}>1,250P</span>
        </div>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════
//  컴포넌트: 매장 안내
// ═══════════════════════════════════════════
function StoreInfo() {
  return (
    <div style={{ padding: "4px 16px 24px" }}>
      <SectionHeader title="매장 안내" />
      <div style={{
        background: COLORS.card, borderRadius: 16, padding: "18px 20px",
        border: `1px solid ${COLORS.border}`,
      }}>
        <div style={{ fontSize: 16, fontWeight: 800, color: COLORS.text, marginBottom: 10 }}>김덕규 베이커리 본점</div>
        <div style={{ fontSize: 13, color: COLORS.textSub, lineHeight: 1.8 }}>
          📍 경남 김해시 구지로 20<br />
          📞 055-325-6610<br />
          🕗 매일 08:00 – 22:00
        </div>
        <div style={{
          marginTop: 14, display: "flex", gap: 8,
        }}>
          <button type="button" style={{
            flex: 1, padding: "10px 0", borderRadius: 10, border: `1px solid ${COLORS.border}`,
            background: COLORS.card, fontSize: 13, fontWeight: 600, color: COLORS.text, cursor: "pointer",
          }}>📞 전화하기</button>
          <button type="button" style={{
            flex: 1, padding: "10px 0", borderRadius: 10, border: "none",
            background: COLORS.primaryLight, fontSize: 13, fontWeight: 600, color: COLORS.primary, cursor: "pointer",
          }}>📍 길찾기</button>
        </div>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════
//  컴포넌트: 하단 네비게이션
// ═══════════════════════════════════════════
function BottomNav({ active, onChange }) {
  const items = [
    { id: "home", label: "홈", emoji: "🏠" },
    { id: "coupon", label: "쿠폰", emoji: "🏷️" },
    { id: "order", label: "주문", emoji: "📋", main: true },
    { id: "membership", label: "멤버십", emoji: "👑" },
    { id: "more", label: "전체", emoji: "☰" },
  ];
  return (
    <div style={{
      position: "fixed", bottom: 0, left: 0, right: 0, zIndex: 200,
      background: COLORS.card, borderTop: `1px solid ${COLORS.border}`,
      display: "flex", justifyContent: "space-around", alignItems: "flex-end",
      paddingBottom: "max(8px, env(safe-area-inset-bottom))",
      boxShadow: "0 -2px 12px rgba(0,0,0,0.05)",
      maxWidth: 480, margin: "0 auto",
    }}>
      {items.map(it => (
        <button type="button" key={it.id} onClick={() => onChange(it.id)} style={{
          flex: 1, display: "flex", flexDirection: "column", alignItems: "center",
          gap: 2, padding: it.main ? "0" : "10px 0 4px",
          background: "none", border: "none", cursor: "pointer",
          position: "relative",
        }}>
          {it.main ? (
            <div style={{
              width: 56, height: 56, borderRadius: 18, marginTop: -18,
              background: `linear-gradient(135deg, ${COLORS.primary}, ${COLORS.accent})`,
              display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
              boxShadow: "0 4px 16px rgba(139,105,20,0.35)",
              gap: 1,
            }}>
              <span style={{ fontSize: 20 }}>{it.emoji}</span>
              <span style={{ fontSize: 9, fontWeight: 800, color: "#fff" }}>{it.label}</span>
            </div>
          ) : (
            <>
              <span style={{ fontSize: 22 }}>{it.emoji}</span>
              <span style={{
                fontSize: 10, fontWeight: active === it.id ? 700 : 500,
                color: active === it.id ? COLORS.primary : COLORS.textSub,
              }}>{it.label}</span>
            </>
          )}
        </button>
      ))}
    </div>
  );
}

// ═══════════════════════════════════════════
//  메인: KDKHome
// ═══════════════════════════════════════════
export default function KDKHome() {
  const [tab, setTab] = useState("home");

  const handleNavigate = (target, catId) => {
    // 주문 페이지로 이동
    const base = window.location.pathname.replace(/\/[^/]*$/, "/");
    const params = catId ? `?type=pickup&cat=${catId}` : "?type=pickup";
    window.location.href = base + "order.html" + params;
  };

  const handleTabChange = (id) => {
    if (id === "order") {
      handleNavigate("order");
      return;
    }
    setTab(id);
  };

  return (
    <>
      <style>{globalCSS}</style>
      <div style={{
        maxWidth: 480, margin: "0 auto", minHeight: "100vh",
        background: COLORS.bg, position: "relative",
        paddingBottom: 80,
      }}>
        <TopBar onCartClick={() => handleNavigate("order")} />
        <BannerCarousel />
        <QuickCategory onNavigate={handleNavigate} />

        <div style={{ height: 8, background: "#f0ebe3" }} />
        <CouponSection />

        <div style={{ height: 8, background: "#f0ebe3" }} />
        <PopularMenu onNavigate={handleNavigate} />

        <div style={{ height: 8, background: "#f0ebe3" }} />
        <MembershipCard />

        <div style={{ height: 8, background: "#f0ebe3" }} />
        <StoreInfo />

        <BottomNav active={tab} onChange={handleTabChange} />
      </div>
    </>
  );
}
