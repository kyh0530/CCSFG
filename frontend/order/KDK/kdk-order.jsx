import { useState, useEffect, useCallback, useRef } from "react";

/* ───────────────────────────────────────────
   김덕규 베이커리 모바일 주문 시스템
   - 매장 픽업 주문 / 테이블 QR 주문
   - PG사 결제 연동 준비 (토스페이먼츠 기준)
   - Pretendard Variable 폰트
   ─────────────────────────────────────────── */

// ── 메뉴 데이터 ──────────────────────────
const CATEGORIES = [
  { id: "signature", name: "시그니처", icon: "★" },
  { id: "bread", name: "빵", icon: "🍞" },
  { id: "cookie", name: "쿠키", icon: "🍪" },
  { id: "cake", name: "케이크", icon: "🎂" },
  { id: "beverage", name: "음료", icon: "☕" },
];

const MENU_ITEMS = [
  // 시그니처
  { id: 1, category: "signature", name: "마늘크림빵", price: 3500, desc: "김덕규 명장의 대표 시그니처", badge: "BEST", img: "🧄" },
  { id: 2, category: "signature", name: "코코넛밀크번", price: 3800, desc: "부드러운 코코넛 밀크 필링", badge: "BEST", img: "🥥" },
  { id: 3, category: "signature", name: "크로넷", price: 4200, desc: "바삭한 크로와상 도넛", badge: "NEW", img: "🥐" },
  { id: 4, category: "signature", name: "소금빵", price: 3000, desc: "겉바속촉 버터 소금빵", img: "🧈" },
  // 빵
  { id: 10, category: "bread", name: "식빵 (1근)", price: 5500, desc: "매일 아침 갓 구운 식빵", img: "🍞" },
  { id: 11, category: "bread", name: "바게트", price: 4500, desc: "프랑스 정통 바게트", img: "🥖" },
  { id: 12, category: "bread", name: "모닝빵 (6개)", price: 4000, desc: "부드러운 모닝빵 세트", img: "🫓" },
  { id: 13, category: "bread", name: "단팥빵", price: 2800, desc: "국산 팥으로 만든 앙금", img: "🫘" },
  { id: 14, category: "bread", name: "크림빵", price: 3000, desc: "진한 커스터드 크림", img: "🍮" },
  { id: 15, category: "bread", name: "카레빵", price: 3200, desc: "매콤한 수제 카레 필링", img: "🟡" },
  // 쿠키
  { id: 20, category: "cookie", name: "코코넛쿠키", price: 7000, desc: "고소한 코코넛 듬뿍", badge: "인기", img: "🥥" },
  { id: 21, category: "cookie", name: "컨츄리쿠키", price: 7000, desc: "초코칩 & 너트 가득", img: "🍫" },
  { id: 22, category: "cookie", name: "로시에쿠키", price: 7000, desc: "로시에 통쿠키", img: "🌰" },
  { id: 23, category: "cookie", name: "호밀쿠키", price: 7000, desc: "건강한 호밀 풍미", img: "🌾" },
  { id: 24, category: "cookie", name: "마카다미아쿠키", price: 7500, desc: "고급 마카다미아 넛", img: "🌿" },
  // 케이크
  { id: 30, category: "cake", name: "생크림 케이크", price: 28000, desc: "부드러운 생크림 (1호)", img: "🎂" },
  { id: 31, category: "cake", name: "초코 케이크", price: 30000, desc: "진한 벨기에 초콜릿 (1호)", img: "🍫" },
  { id: 32, category: "cake", name: "치즈 케이크", price: 25000, desc: "뉴욕 스타일 치즈 (1호)", img: "🧀" },
  { id: 33, category: "cake", name: "롤 케이크", price: 18000, desc: "촉촉한 생크림 롤", img: "🌀" },
  // 음료
  { id: 40, category: "beverage", name: "아메리카노", price: 4500, desc: "스페셜티 원두 사용", img: "☕", options: ["HOT", "ICE"] },
  { id: 41, category: "beverage", name: "카페라떼", price: 5000, desc: "고소한 우유 라떼", img: "🥛", options: ["HOT", "ICE"] },
  { id: 42, category: "beverage", name: "수제 착즙주스", price: 5500, desc: "신선한 과일 착즙", img: "🧃" },
  { id: 43, category: "beverage", name: "수제청 에이드", price: 5500, desc: "레몬/자몽/청포도", img: "🍋", options: ["레몬", "자몽", "청포도"] },
];

// ── 유틸리티 ──────────────────────────────
const fmt = (n) => n.toLocaleString("ko-KR");
const genOrderNo = () => {
  const d = new Date();
  const pad = (n, l = 2) => String(n).padStart(l, "0");
  return `KDK${pad(d.getMonth() + 1)}${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}${Math.floor(Math.random() * 100).toString().padStart(2, "0")}`;
};

// ── 스타일 ──────────────────────────────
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
  badgeBest: "#C0392B",
  badgeNew: "#2E86AB",
};

const baseStyles = `
@import url('https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css');

* { margin: 0; padding: 0; box-sizing: border-box; }
html { font-size: 16px; }
body { font-family: 'Pretendard Variable', Pretendard, -apple-system, BlinkMacSystemFont, sans-serif; }

::-webkit-scrollbar { width: 0; height: 0; }
input, textarea, select, button { font-family: inherit; }

@keyframes fadeIn { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: translateY(0); } }
@keyframes slideUp { from { opacity: 0; transform: translateY(100%); } to { opacity: 1; transform: translateY(0); } }
@keyframes slideDown { from { opacity: 0; transform: translateY(-20px); } to { opacity: 1; transform: translateY(0); } }
@keyframes scaleIn { from { opacity: 0; transform: scale(0.9); } to { opacity: 1; transform: scale(1); } }
@keyframes pulse { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.15); } }
@keyframes spin { to { transform: rotate(360deg); } }
@keyframes cartBounce { 0% { transform: scale(1); } 40% { transform: scale(1.25); } 100% { transform: scale(1); } }
`;

// ── 컴포넌트: 헤더 ──────────────────────
function Header({ orderType, tableNo, onBack, cartCount, onCartClick }) {
  return (
    <div style={{
      position: "sticky", top: 0, zIndex: 100,
      background: `linear-gradient(135deg, ${COLORS.primary} 0%, ${COLORS.primaryDark} 100%)`,
      padding: "0 16px", height: 56, display: "flex", alignItems: "center", justifyContent: "space-between",
      boxShadow: "0 2px 12px rgba(107,79,14,0.25)",
    }}>
      {onBack ? (
        <button onClick={onBack} style={{
          background: "none", border: "none", color: "#fff", fontSize: 22, cursor: "pointer",
          width: 40, height: 40, display: "flex", alignItems: "center", justifyContent: "center",
          borderRadius: 12, transition: "background .2s",
        }}
        onMouseEnter={e => e.currentTarget.style.background = "rgba(255,255,255,0.15)"}
        onMouseLeave={e => e.currentTarget.style.background = "none"}
        >←</button>
      ) : <div style={{ width: 40 }} />}

      <div style={{ textAlign: "center" }}>
        <div style={{ color: "#fff", fontSize: 17, fontWeight: 700, letterSpacing: -0.3 }}>김덕규 베이커리</div>
        {orderType && (
          <div style={{ color: "rgba(255,255,255,0.75)", fontSize: 11, marginTop: 1, fontWeight: 500 }}>
            {orderType === "pickup" ? "픽업 주문" : `테이블 ${tableNo || ""} 주문`}
          </div>
        )}
      </div>

      <button onClick={onCartClick} style={{
        background: "rgba(255,255,255,0.15)", border: "none", color: "#fff", fontSize: 20,
        width: 40, height: 40, borderRadius: 12, cursor: "pointer", position: "relative",
        display: "flex", alignItems: "center", justifyContent: "center", transition: "background .2s",
      }}
      onMouseEnter={e => e.currentTarget.style.background = "rgba(255,255,255,0.25)"}
      onMouseLeave={e => e.currentTarget.style.background = "rgba(255,255,255,0.15)"}
      >
        🛒
        {cartCount > 0 && (
          <span key={cartCount} style={{
            position: "absolute", top: -4, right: -4, background: COLORS.danger, color: "#fff",
            fontSize: 11, fontWeight: 800, minWidth: 20, height: 20, borderRadius: 10,
            display: "flex", alignItems: "center", justifyContent: "center", padding: "0 5px",
            animation: "cartBounce 0.3s ease",
          }}>{cartCount}</span>
        )}
      </button>
    </div>
  );
}

// ── 컴포넌트: 카테고리 탭 ────────────────
function CategoryTabs({ active, onChange }) {
  const ref = useRef(null);
  useEffect(() => {
    if (ref.current) {
      const btn = ref.current.querySelector(`[data-cat="${active}"]`);
      if (btn) btn.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
    }
  }, [active]);

  return (
    <div ref={ref} style={{
      position: "sticky", top: 56, zIndex: 90, background: COLORS.bg,
      display: "flex", gap: 8, padding: "12px 16px", overflowX: "auto",
      borderBottom: `1px solid ${COLORS.border}`,
    }}>
      {CATEGORIES.map(c => (
        <button key={c.id} data-cat={c.id} onClick={() => onChange(c.id)} style={{
          flexShrink: 0, padding: "8px 16px", borderRadius: 20, border: "none", cursor: "pointer",
          fontSize: 14, fontWeight: active === c.id ? 700 : 500, transition: "all 0.2s",
          background: active === c.id ? COLORS.primary : "transparent",
          color: active === c.id ? "#fff" : COLORS.textSub,
          boxShadow: active === c.id ? "0 2px 8px rgba(139,105,20,0.3)" : "none",
        }}>
          <span style={{ marginRight: 4 }}>{c.icon}</span>{c.name}
        </button>
      ))}
    </div>
  );
}

// ── 컴포넌트: 메뉴 카드 ─────────────────
function MenuItem({ item, qty, onAdd, onRemove }) {
  return (
    <div style={{
      background: COLORS.card, borderRadius: 16, padding: 16,
      display: "flex", gap: 14, alignItems: "center",
      boxShadow: "0 1px 4px rgba(44,36,22,0.06)",
      border: `1px solid ${qty > 0 ? COLORS.accent : COLORS.border}`,
      transition: "all 0.2s", animation: "fadeIn 0.3s ease",
    }}>
      {/* 이미지 영역 */}
      <div style={{
        width: 72, height: 72, borderRadius: 14, flexShrink: 0,
        background: COLORS.primaryLight, display: "flex", alignItems: "center", justifyContent: "center",
        fontSize: 36, position: "relative",
      }}>
        {item.img}
        {item.badge && (
          <span style={{
            position: "absolute", top: -4, left: -4, fontSize: 9, fontWeight: 800, color: "#fff",
            background: item.badge === "BEST" ? COLORS.badgeBest : item.badge === "NEW" ? COLORS.badgeNew : COLORS.accent,
            padding: "2px 6px", borderRadius: 6, letterSpacing: 0.5,
          }}>{item.badge}</span>
        )}
      </div>

      {/* 정보 */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 15, fontWeight: 700, color: COLORS.text, marginBottom: 3 }}>{item.name}</div>
        <div style={{ fontSize: 12, color: COLORS.textSub, marginBottom: 6, lineHeight: 1.3 }}>{item.desc}</div>
        <div style={{ fontSize: 16, fontWeight: 800, color: COLORS.primary }}>{fmt(item.price)}원</div>
      </div>

      {/* 수량 조절 */}
      <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
        {qty > 0 ? (
          <>
            <button onClick={() => onRemove(item.id)} style={{
              width: 32, height: 32, borderRadius: 10, border: `1.5px solid ${COLORS.border}`,
              background: "#fff", cursor: "pointer", fontSize: 16, fontWeight: 700, color: COLORS.textSub,
              display: "flex", alignItems: "center", justifyContent: "center", transition: "all .15s",
            }}>−</button>
            <span style={{ fontSize: 16, fontWeight: 800, color: COLORS.text, minWidth: 24, textAlign: "center" }}>{qty}</span>
            <button onClick={() => onAdd(item.id)} style={{
              width: 32, height: 32, borderRadius: 10, border: "none",
              background: COLORS.primary, cursor: "pointer", fontSize: 16, fontWeight: 700, color: "#fff",
              display: "flex", alignItems: "center", justifyContent: "center", transition: "all .15s",
              boxShadow: "0 2px 6px rgba(139,105,20,0.3)",
            }}>+</button>
          </>
        ) : (
          <button onClick={() => onAdd(item.id)} style={{
            width: 36, height: 36, borderRadius: 12, border: "none",
            background: COLORS.primary, cursor: "pointer", fontSize: 18, fontWeight: 700, color: "#fff",
            display: "flex", alignItems: "center", justifyContent: "center", transition: "all .15s",
            boxShadow: "0 2px 6px rgba(139,105,20,0.3)",
          }}>+</button>
        )}
      </div>
    </div>
  );
}

// ── 컴포넌트: 하단 주문 바 ──────────────
function BottomBar({ totalQty, totalPrice, onClick }) {
  if (totalQty === 0) return null;
  return (
    <div style={{
      position: "fixed", bottom: 0, left: 0, right: 0, zIndex: 100,
      padding: "12px 16px", paddingBottom: "max(12px, env(safe-area-inset-bottom))",
      background: "rgba(250,247,242,0.92)", backdropFilter: "blur(12px)",
      borderTop: `1px solid ${COLORS.border}`,
    }}>
      <button onClick={onClick} style={{
        width: "100%", padding: "16px 24px", borderRadius: 16, border: "none", cursor: "pointer",
        background: `linear-gradient(135deg, ${COLORS.primary} 0%, ${COLORS.primaryDark} 100%)`,
        color: "#fff", display: "flex", alignItems: "center", justifyContent: "space-between",
        boxShadow: "0 4px 16px rgba(107,79,14,0.35)", transition: "transform .15s",
      }}
      onMouseDown={e => e.currentTarget.style.transform = "scale(0.98)"}
      onMouseUp={e => e.currentTarget.style.transform = "scale(1)"}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{
            background: "rgba(255,255,255,0.2)", borderRadius: 8, width: 28, height: 28,
            display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 800,
          }}>{totalQty}</span>
          <span style={{ fontSize: 16, fontWeight: 700 }}>주문하기</span>
        </div>
        <span style={{ fontSize: 18, fontWeight: 800 }}>{fmt(totalPrice)}원</span>
      </button>
    </div>
  );
}

// ── 컴포넌트: 장바구니 시트 ─────────────
function CartSheet({ cart, items, onClose, onAdd, onRemove, onClear, onOrder }) {
  const cartItems = Object.entries(cart).filter(([, q]) => q > 0).map(([id, qty]) => {
    const item = items.find(i => i.id === Number(id));
    return item ? { ...item, qty } : null;
  }).filter(Boolean);

  const total = cartItems.reduce((s, i) => s + i.price * i.qty, 0);

  return (
    <div style={{
      position: "fixed", inset: 0, zIndex: 200,
      background: "rgba(44,36,22,0.5)", backdropFilter: "blur(4px)",
      display: "flex", flexDirection: "column", justifyContent: "flex-end",
    }} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div style={{
        background: COLORS.bg, borderRadius: "24px 24px 0 0",
        maxHeight: "80vh", display: "flex", flexDirection: "column",
        animation: "slideUp 0.3s ease",
      }}>
        {/* 핸들 */}
        <div style={{ padding: "12px 0 4px", display: "flex", justifyContent: "center" }}>
          <div style={{ width: 40, height: 4, borderRadius: 2, background: COLORS.border }} />
        </div>

        {/* 헤더 */}
        <div style={{ padding: "8px 20px 16px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <h2 style={{ fontSize: 20, fontWeight: 800, color: COLORS.text }}>장바구니</h2>
          <div style={{ display: "flex", gap: 8 }}>
            {cartItems.length > 0 && (
              <button onClick={onClear} style={{
                background: "none", border: `1px solid ${COLORS.border}`, borderRadius: 8,
                padding: "6px 12px", fontSize: 12, color: COLORS.textSub, cursor: "pointer", fontWeight: 600,
              }}>전체삭제</button>
            )}
            <button onClick={onClose} style={{
              background: "none", border: "none", fontSize: 22, color: COLORS.textSub, cursor: "pointer",
            }}>✕</button>
          </div>
        </div>

        {/* 아이템 리스트 */}
        <div style={{ flex: 1, overflowY: "auto", padding: "0 20px 16px" }}>
          {cartItems.length === 0 ? (
            <div style={{ textAlign: "center", padding: "48px 0", color: COLORS.textLight }}>
              <div style={{ fontSize: 48, marginBottom: 12 }}>🧺</div>
              <div style={{ fontSize: 15, fontWeight: 600 }}>장바구니가 비어있습니다</div>
              <div style={{ fontSize: 13, marginTop: 4 }}>맛있는 빵을 담아보세요!</div>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {cartItems.map(item => (
                <div key={item.id} style={{
                  background: COLORS.card, borderRadius: 14, padding: 14,
                  display: "flex", alignItems: "center", gap: 12,
                  border: `1px solid ${COLORS.border}`,
                }}>
                  <div style={{
                    width: 48, height: 48, borderRadius: 12, background: COLORS.primaryLight,
                    display: "flex", alignItems: "center", justifyContent: "center", fontSize: 24, flexShrink: 0,
                  }}>{item.img}</div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 14, fontWeight: 700, color: COLORS.text }}>{item.name}</div>
                    <div style={{ fontSize: 14, fontWeight: 700, color: COLORS.primary, marginTop: 2 }}>
                      {fmt(item.price * item.qty)}원
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <button onClick={() => onRemove(item.id)} style={{
                      width: 28, height: 28, borderRadius: 8, border: `1px solid ${COLORS.border}`,
                      background: "#fff", cursor: "pointer", fontSize: 14, fontWeight: 700, color: COLORS.textSub,
                      display: "flex", alignItems: "center", justifyContent: "center",
                    }}>−</button>
                    <span style={{ fontSize: 15, fontWeight: 800, minWidth: 20, textAlign: "center" }}>{item.qty}</span>
                    <button onClick={() => onAdd(item.id)} style={{
                      width: 28, height: 28, borderRadius: 8, border: "none",
                      background: COLORS.primary, cursor: "pointer", fontSize: 14, fontWeight: 700, color: "#fff",
                      display: "flex", alignItems: "center", justifyContent: "center",
                    }}>+</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 하단 결제 */}
        {cartItems.length > 0 && (
          <div style={{
            padding: "16px 20px", paddingBottom: "max(16px, env(safe-area-inset-bottom))",
            borderTop: `1px solid ${COLORS.border}`, background: COLORS.card,
          }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 14 }}>
              <span style={{ fontSize: 15, fontWeight: 600, color: COLORS.textSub }}>총 주문금액</span>
              <span style={{ fontSize: 20, fontWeight: 800, color: COLORS.primary }}>{fmt(total)}원</span>
            </div>
            <button onClick={onOrder} style={{
              width: "100%", padding: "16px", borderRadius: 14, border: "none", cursor: "pointer",
              background: `linear-gradient(135deg, ${COLORS.primary} 0%, ${COLORS.primaryDark} 100%)`,
              color: "#fff", fontSize: 16, fontWeight: 700,
              boxShadow: "0 4px 16px rgba(107,79,14,0.3)",
            }}>결제하기</button>
          </div>
        )}
      </div>
    </div>
  );
}

// ── 컴포넌트: 주문 확인/결제 페이지 ───────
function OrderConfirm({ cart, items, orderType, tableNo, onBack, onPayment }) {
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [pickupTime, setPickupTime] = useState("");
  const [request, setRequest] = useState("");
  const [paying, setPaying] = useState(false);

  const cartItems = Object.entries(cart).filter(([, q]) => q > 0).map(([id, qty]) => {
    const item = items.find(i => i.id === Number(id));
    return item ? { ...item, qty } : null;
  }).filter(Boolean);
  const total = cartItems.reduce((s, i) => s + i.price * i.qty, 0);

  const canSubmit = orderType === "table" || (customerPhone.length >= 10 && pickupTime);

  const handlePay = () => {
    setPaying(true);
    // PG 결제 연동 시뮬레이션 (실제로는 토스페이먼츠 SDK 호출)
    setTimeout(() => {
      const orderNo = genOrderNo();
      onPayment({
        orderNo,
        items: cartItems,
        total,
        orderType,
        tableNo,
        customer: { name: customerName, phone: customerPhone },
        pickupTime,
        request,
        paidAt: new Date().toLocaleString("ko-KR"),
      });
    }, 2000);
  };

  // 픽업 시간 옵션 생성
  const timeOptions = [];
  const now = new Date();
  for (let i = 0; i < 12; i++) {
    const t = new Date(now.getTime() + (20 + i * 10) * 60000);
    const h = t.getHours();
    const m = Math.floor(t.getMinutes() / 10) * 10;
    const label = `${h < 10 ? "0" : ""}${h}:${m < 10 ? "0" : ""}${m}`;
    if (!timeOptions.includes(label) && h >= 8 && h < 22) timeOptions.push(label);
  }

  const inputStyle = {
    width: "100%", padding: "14px 16px", borderRadius: 12, fontSize: 15,
    border: `1.5px solid ${COLORS.border}`, background: COLORS.card, outline: "none",
    color: COLORS.text, fontWeight: 500, transition: "border .2s",
  };

  return (
    <div style={{ background: COLORS.bg, minHeight: "100vh" }}>
      <Header orderType={orderType} tableNo={tableNo} onBack={onBack} cartCount={0} onCartClick={() => {}} />

      <div style={{ padding: "20px 16px 120px", animation: "fadeIn 0.3s ease" }}>
        {/* 주문 요약 */}
        <div style={{ background: COLORS.card, borderRadius: 16, padding: 20, marginBottom: 16, border: `1px solid ${COLORS.border}` }}>
          <h3 style={{ fontSize: 17, fontWeight: 800, color: COLORS.text, marginBottom: 16 }}>주문 내역</h3>
          {cartItems.map(item => (
            <div key={item.id} style={{
              display: "flex", justifyContent: "space-between", alignItems: "center",
              padding: "10px 0", borderBottom: `1px solid ${COLORS.border}`,
            }}>
              <div>
                <span style={{ fontSize: 14, fontWeight: 600 }}>{item.name}</span>
                <span style={{ fontSize: 13, color: COLORS.textSub, marginLeft: 8 }}>× {item.qty}</span>
              </div>
              <span style={{ fontSize: 14, fontWeight: 700, color: COLORS.text }}>{fmt(item.price * item.qty)}원</span>
            </div>
          ))}
          <div style={{ display: "flex", justifyContent: "space-between", marginTop: 16 }}>
            <span style={{ fontSize: 16, fontWeight: 700 }}>합계</span>
            <span style={{ fontSize: 20, fontWeight: 800, color: COLORS.primary }}>{fmt(total)}원</span>
          </div>
        </div>

        {/* 주문 정보 입력 */}
        <div style={{ background: COLORS.card, borderRadius: 16, padding: 20, marginBottom: 16, border: `1px solid ${COLORS.border}` }}>
          <h3 style={{ fontSize: 17, fontWeight: 800, color: COLORS.text, marginBottom: 16 }}>
            {orderType === "pickup" ? "픽업 정보" : "주문 정보"}
          </h3>
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {orderType === "pickup" && (
              <>
                <div>
                  <label style={{ fontSize: 13, fontWeight: 600, color: COLORS.textSub, marginBottom: 6, display: "block" }}>
                    연락처 <span style={{ color: COLORS.danger }}>*</span>
                  </label>
                  <input
                    type="tel" placeholder="010-0000-0000" value={customerPhone}
                    onChange={e => setCustomerPhone(e.target.value.replace(/[^0-9-]/g, ""))}
                    style={inputStyle}
                    onFocus={e => e.target.style.borderColor = COLORS.primary}
                    onBlur={e => e.target.style.borderColor = COLORS.border}
                  />
                </div>
                <div>
                  <label style={{ fontSize: 13, fontWeight: 600, color: COLORS.textSub, marginBottom: 6, display: "block" }}>
                    이름 (선택)
                  </label>
                  <input
                    type="text" placeholder="주문자 이름" value={customerName}
                    onChange={e => setCustomerName(e.target.value)}
                    style={inputStyle}
                    onFocus={e => e.target.style.borderColor = COLORS.primary}
                    onBlur={e => e.target.style.borderColor = COLORS.border}
                  />
                </div>
                <div>
                  <label style={{ fontSize: 13, fontWeight: 600, color: COLORS.textSub, marginBottom: 6, display: "block" }}>
                    픽업 시간 <span style={{ color: COLORS.danger }}>*</span>
                  </label>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    {timeOptions.map(t => (
                      <button key={t} onClick={() => setPickupTime(t)} style={{
                        padding: "10px 16px", borderRadius: 10, border: `1.5px solid ${pickupTime === t ? COLORS.primary : COLORS.border}`,
                        background: pickupTime === t ? COLORS.primaryLight : COLORS.card,
                        color: pickupTime === t ? COLORS.primary : COLORS.text,
                        fontSize: 14, fontWeight: pickupTime === t ? 700 : 500, cursor: "pointer",
                        transition: "all .2s",
                      }}>{t}</button>
                    ))}
                  </div>
                </div>
              </>
            )}
            <div>
              <label style={{ fontSize: 13, fontWeight: 600, color: COLORS.textSub, marginBottom: 6, display: "block" }}>
                요청사항 (선택)
              </label>
              <textarea
                rows={2} placeholder="예: 포장 부탁드립니다" value={request}
                onChange={e => setRequest(e.target.value)}
                style={{ ...inputStyle, resize: "none", lineHeight: 1.5 }}
                onFocus={e => e.target.style.borderColor = COLORS.primary}
                onBlur={e => e.target.style.borderColor = COLORS.border}
              />
            </div>
          </div>
        </div>

        {/* 결제 수단 (PG 연동 안내) */}
        <div style={{ background: COLORS.card, borderRadius: 16, padding: 20, border: `1px solid ${COLORS.border}` }}>
          <h3 style={{ fontSize: 17, fontWeight: 800, color: COLORS.text, marginBottom: 16 }}>결제 수단</h3>
          <div style={{
            display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10,
          }}>
            {[
              { label: "신용/체크카드", icon: "💳", active: true },
              { label: "카카오페이", icon: "🟡", active: false },
              { label: "네이버페이", icon: "🟢", active: false },
              { label: "토스페이", icon: "🔵", active: false },
            ].map(m => (
              <button key={m.label} style={{
                padding: "14px 12px", borderRadius: 12, cursor: m.active ? "pointer" : "default",
                border: `1.5px solid ${m.active ? COLORS.primary : COLORS.border}`,
                background: m.active ? COLORS.primaryLight : COLORS.bg,
                opacity: m.active ? 1 : 0.5, display: "flex", flexDirection: "column",
                alignItems: "center", gap: 4, position: "relative",
              }}>
                <span style={{ fontSize: 24 }}>{m.icon}</span>
                <span style={{ fontSize: 12, fontWeight: 600, color: m.active ? COLORS.primary : COLORS.textSub }}>{m.label}</span>
                {!m.active && (
                  <span style={{ fontSize: 9, color: COLORS.textLight, fontWeight: 500 }}>준비중</span>
                )}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 결제 버튼 */}
      <div style={{
        position: "fixed", bottom: 0, left: 0, right: 0,
        padding: "12px 16px", paddingBottom: "max(12px, env(safe-area-inset-bottom))",
        background: "rgba(250,247,242,0.92)", backdropFilter: "blur(12px)",
        borderTop: `1px solid ${COLORS.border}`,
      }}>
        <button onClick={handlePay} disabled={!canSubmit || paying} style={{
          width: "100%", padding: "16px", borderRadius: 14, border: "none", cursor: canSubmit && !paying ? "pointer" : "not-allowed",
          background: canSubmit && !paying
            ? `linear-gradient(135deg, ${COLORS.primary} 0%, ${COLORS.primaryDark} 100%)`
            : COLORS.border,
          color: canSubmit && !paying ? "#fff" : COLORS.textLight,
          fontSize: 16, fontWeight: 700,
          boxShadow: canSubmit && !paying ? "0 4px 16px rgba(107,79,14,0.3)" : "none",
          display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
        }}>
          {paying ? (
            <>
              <span style={{ display: "inline-block", width: 18, height: 18, border: "2px solid rgba(255,255,255,0.3)", borderTopColor: "#fff", borderRadius: "50%", animation: "spin 0.8s linear infinite" }} />
              결제 처리 중...
            </>
          ) : (
            <>{fmt(total)}원 결제하기</>
          )}
        </button>
      </div>
    </div>
  );
}

// ── 컴포넌트: 주문 완료 ────────────────
function OrderComplete({ orderData, onNewOrder }) {
  return (
    <div style={{ background: COLORS.bg, minHeight: "100vh", padding: "0 16px" }}>
      <div style={{ paddingTop: 60, textAlign: "center", animation: "scaleIn 0.4s ease" }}>
        <div style={{ fontSize: 64, marginBottom: 16 }}>✅</div>
        <h2 style={{ fontSize: 24, fontWeight: 800, color: COLORS.text, marginBottom: 8 }}>주문이 완료되었습니다!</h2>
        <p style={{ fontSize: 14, color: COLORS.textSub, marginBottom: 32 }}>
          {orderData.orderType === "pickup"
            ? `${orderData.pickupTime}에 매장에서 픽업해주세요`
            : `테이블 ${orderData.tableNo}번으로 준비되면 알려드리겠습니다`}
        </p>

        {/* 주문 정보 카드 */}
        <div style={{
          background: COLORS.card, borderRadius: 20, padding: 24, textAlign: "left",
          border: `1px solid ${COLORS.border}`, boxShadow: "0 2px 12px rgba(44,36,22,0.06)",
        }}>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 20 }}>
            <div>
              <div style={{ fontSize: 12, color: COLORS.textSub, fontWeight: 600, marginBottom: 2 }}>주문번호</div>
              <div style={{ fontSize: 20, fontWeight: 800, color: COLORS.primary, letterSpacing: 1 }}>{orderData.orderNo}</div>
            </div>
            <div style={{ textAlign: "right" }}>
              <div style={{ fontSize: 12, color: COLORS.textSub, fontWeight: 600, marginBottom: 2 }}>주문시간</div>
              <div style={{ fontSize: 13, fontWeight: 600, color: COLORS.text }}>{orderData.paidAt}</div>
            </div>
          </div>

          <div style={{ borderTop: `1px dashed ${COLORS.border}`, paddingTop: 16, marginBottom: 16 }}>
            {orderData.items.map(item => (
              <div key={item.id} style={{ display: "flex", justifyContent: "space-between", padding: "6px 0" }}>
                <span style={{ fontSize: 14, color: COLORS.text }}>
                  {item.name} <span style={{ color: COLORS.textSub }}>× {item.qty}</span>
                </span>
                <span style={{ fontSize: 14, fontWeight: 600 }}>{fmt(item.price * item.qty)}원</span>
              </div>
            ))}
          </div>

          <div style={{
            borderTop: `2px solid ${COLORS.text}`, paddingTop: 14,
            display: "flex", justifyContent: "space-between",
          }}>
            <span style={{ fontSize: 16, fontWeight: 700 }}>결제 금액</span>
            <span style={{ fontSize: 22, fontWeight: 800, color: COLORS.primary }}>{fmt(orderData.total)}원</span>
          </div>

          {orderData.request && (
            <div style={{
              marginTop: 14, padding: "10px 14px", borderRadius: 10,
              background: COLORS.primaryLight, fontSize: 13, color: COLORS.textSub,
            }}>
              💬 {orderData.request}
            </div>
          )}
        </div>

        {/* 매장 안내 */}
        <div style={{
          background: COLORS.card, borderRadius: 16, padding: 20, marginTop: 16,
          border: `1px solid ${COLORS.border}`, textAlign: "center",
        }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: COLORS.text, marginBottom: 8 }}>김덕규 베이커리</div>
          <div style={{ fontSize: 13, color: COLORS.textSub, lineHeight: 1.6 }}>
            📍 경남 김해시 구지로 20<br />
            📞 055-325-6610<br />
            🕗 매일 08:00 - 22:00
          </div>
        </div>

        <button onClick={onNewOrder} style={{
          marginTop: 24, marginBottom: 40, padding: "14px 32px", borderRadius: 14,
          border: `1.5px solid ${COLORS.primary}`, background: "transparent",
          color: COLORS.primary, fontSize: 15, fontWeight: 700, cursor: "pointer",
        }}>새 주문하기</button>
      </div>
    </div>
  );
}

// ── 메인 앱 ──────────────────────────────
export default function KDKBakeryOrder() {
  // URL 파라미터에서 주문 타입 & 테이블 번호 파싱
  const getParams = () => {
    try {
      const params = new URLSearchParams(window.location.search);
      const type = params.get("type"); // "pickup" or "table"
      const table = params.get("table"); // 테이블 번호
      if (type === "table" && table) return { type: "table", table };
      if (type === "pickup") return { type: "pickup", table: null };
    } catch (e) {}
    return { type: null, table: null };
  };

  const urlParams = getParams();

  const [screen, setScreen] = useState(urlParams.type ? "menu" : "landing");
  const [orderType, setOrderType] = useState(urlParams.type);
  const [tableNo, setTableNo] = useState(urlParams.table);
  const [activeCat, setActiveCat] = useState("signature");
  const [cart, setCart] = useState({});
  const [showCart, setShowCart] = useState(false);
  const [orderData, setOrderData] = useState(null);

  const addItem = useCallback((id) => {
    setCart(prev => ({ ...prev, [id]: (prev[id] || 0) + 1 }));
  }, []);

  const removeItem = useCallback((id) => {
    setCart(prev => {
      const next = { ...prev };
      if (next[id] > 1) next[id]--;
      else delete next[id];
      return next;
    });
  }, []);

  const clearCart = useCallback(() => setCart({}), []);

  const totalQty = Object.values(cart).reduce((s, q) => s + q, 0);
  const totalPrice = Object.entries(cart).reduce((s, [id, qty]) => {
    const item = MENU_ITEMS.find(i => i.id === Number(id));
    return s + (item ? item.price * qty : 0);
  }, 0);

  const filteredItems = MENU_ITEMS.filter(i => i.category === activeCat);

  // ── 랜딩: 주문 타입 선택 ──────────────
  if (screen === "landing") {
    return (
      <div style={{ background: COLORS.bg, minHeight: "100vh" }}>
        <style>{baseStyles}</style>

        <div style={{
          background: `linear-gradient(135deg, ${COLORS.primary} 0%, ${COLORS.primaryDark} 100%)`,
          padding: "48px 24px 40px", textAlign: "center", position: "relative", overflow: "hidden",
        }}>
          <div style={{
            position: "absolute", top: -30, right: -30, width: 120, height: 120,
            borderRadius: "50%", background: "rgba(255,255,255,0.06)",
          }} />
          <div style={{
            position: "absolute", bottom: -20, left: -20, width: 80, height: 80,
            borderRadius: "50%", background: "rgba(255,255,255,0.04)",
          }} />

          <div style={{ fontSize: 48, marginBottom: 16 }}>🍞</div>
          <h1 style={{ color: "#fff", fontSize: 26, fontWeight: 800, marginBottom: 6, letterSpacing: -0.5 }}>
            김덕규 베이커리
          </h1>
          <p style={{ color: "rgba(255,255,255,0.7)", fontSize: 13, fontWeight: 500, letterSpacing: 2 }}>
            SLOW BUT HONEST
          </p>
          <p style={{ color: "rgba(255,255,255,0.5)", fontSize: 12, marginTop: 8, fontWeight: 500 }}>
            대한민국 제과명장 14호 · 김해 40년 전통
          </p>
        </div>

        <div style={{ padding: "32px 20px", animation: "fadeIn 0.4s ease" }}>
          <h2 style={{ fontSize: 18, fontWeight: 800, color: COLORS.text, marginBottom: 20, textAlign: "center" }}>
            주문 방식을 선택해주세요
          </h2>

          {/* 픽업 주문 */}
          <button
            onClick={() => { setOrderType("pickup"); setScreen("menu"); }}
            style={{
              width: "100%", padding: "24px 20px", borderRadius: 20, border: `1.5px solid ${COLORS.border}`,
              background: COLORS.card, cursor: "pointer", textAlign: "left", marginBottom: 14,
              display: "flex", alignItems: "center", gap: 16, transition: "all .2s",
              boxShadow: "0 2px 8px rgba(44,36,22,0.04)",
            }}
            onMouseEnter={e => { e.currentTarget.style.borderColor = COLORS.primary; e.currentTarget.style.boxShadow = "0 4px 16px rgba(139,105,20,0.12)"; }}
            onMouseLeave={e => { e.currentTarget.style.borderColor = COLORS.border; e.currentTarget.style.boxShadow = "0 2px 8px rgba(44,36,22,0.04)"; }}
          >
            <div style={{
              width: 56, height: 56, borderRadius: 16, background: COLORS.primaryLight,
              display: "flex", alignItems: "center", justifyContent: "center", fontSize: 28, flexShrink: 0,
            }}>🛍️</div>
            <div>
              <div style={{ fontSize: 17, fontWeight: 800, color: COLORS.text, marginBottom: 4 }}>픽업 주문</div>
              <div style={{ fontSize: 13, color: COLORS.textSub, lineHeight: 1.4 }}>미리 주문하고 매장에서 바로 수령</div>
            </div>
            <div style={{ marginLeft: "auto", fontSize: 20, color: COLORS.textLight }}>›</div>
          </button>

          {/* 테이블 주문 */}
          <button
            onClick={() => {
              const t = prompt("테이블 번호를 입력해주세요 (예: 1, 2, 3...)");
              if (t && !isNaN(t)) {
                setOrderType("table");
                setTableNo(t);
                setScreen("menu");
              }
            }}
            style={{
              width: "100%", padding: "24px 20px", borderRadius: 20, border: `1.5px solid ${COLORS.border}`,
              background: COLORS.card, cursor: "pointer", textAlign: "left",
              display: "flex", alignItems: "center", gap: 16, transition: "all .2s",
              boxShadow: "0 2px 8px rgba(44,36,22,0.04)",
            }}
            onMouseEnter={e => { e.currentTarget.style.borderColor = COLORS.primary; e.currentTarget.style.boxShadow = "0 4px 16px rgba(139,105,20,0.12)"; }}
            onMouseLeave={e => { e.currentTarget.style.borderColor = COLORS.border; e.currentTarget.style.boxShadow = "0 2px 8px rgba(44,36,22,0.04)"; }}
          >
            <div style={{
              width: 56, height: 56, borderRadius: 16, background: COLORS.primaryLight,
              display: "flex", alignItems: "center", justifyContent: "center", fontSize: 28, flexShrink: 0,
            }}>📱</div>
            <div>
              <div style={{ fontSize: 17, fontWeight: 800, color: COLORS.text, marginBottom: 4 }}>테이블 주문</div>
              <div style={{ fontSize: 13, color: COLORS.textSub, lineHeight: 1.4 }}>QR코드로 테이블에서 바로 주문</div>
            </div>
            <div style={{ marginLeft: "auto", fontSize: 20, color: COLORS.textLight }}>›</div>
          </button>

          <p style={{ textAlign: "center", fontSize: 11, color: COLORS.textLight, marginTop: 24, lineHeight: 1.6 }}>
            📍 경남 김해시 구지로 20 · 📞 055-325-6610<br />
            매일 08:00 - 22:00
          </p>
        </div>
      </div>
    );
  }

  // ── 주문 완료 ──────────────────────────
  if (screen === "complete" && orderData) {
    return (
      <>
        <style>{baseStyles}</style>
        <OrderComplete
          orderData={orderData}
          onNewOrder={() => {
            setCart({});
            setOrderData(null);
            setScreen("landing");
            setOrderType(null);
            setTableNo(null);
          }}
        />
      </>
    );
  }

  // ── 결제 확인 ──────────────────────────
  if (screen === "confirm") {
    return (
      <>
        <style>{baseStyles}</style>
        <OrderConfirm
          cart={cart} items={MENU_ITEMS} orderType={orderType} tableNo={tableNo}
          onBack={() => setScreen("menu")}
          onPayment={(data) => { setOrderData(data); setScreen("complete"); }}
        />
      </>
    );
  }

  // ── 메뉴 화면 ──────────────────────────
  return (
    <div style={{ background: COLORS.bg, minHeight: "100vh", paddingBottom: totalQty > 0 ? 90 : 20 }}>
      <style>{baseStyles}</style>

      <Header
        orderType={orderType} tableNo={tableNo}
        onBack={() => { setScreen("landing"); setOrderType(null); setTableNo(null); }}
        cartCount={totalQty}
        onCartClick={() => setShowCart(true)}
      />

      <CategoryTabs active={activeCat} onChange={setActiveCat} />

      {/* 카테고리 타이틀 */}
      <div style={{ padding: "16px 16px 8px" }}>
        <h2 style={{ fontSize: 20, fontWeight: 800, color: COLORS.text }}>
          {CATEGORIES.find(c => c.id === activeCat)?.icon} {CATEGORIES.find(c => c.id === activeCat)?.name}
        </h2>
      </div>

      {/* 메뉴 리스트 */}
      <div style={{ padding: "0 16px", display: "flex", flexDirection: "column", gap: 10 }}>
        {filteredItems.map((item, i) => (
          <div key={item.id} style={{ animationDelay: `${i * 0.05}s` }}>
            <MenuItem
              item={item} qty={cart[item.id] || 0}
              onAdd={addItem} onRemove={removeItem}
            />
          </div>
        ))}
      </div>

      <BottomBar totalQty={totalQty} totalPrice={totalPrice} onClick={() => setShowCart(true)} />

      {showCart && (
        <CartSheet
          cart={cart} items={MENU_ITEMS}
          onClose={() => setShowCart(false)}
          onAdd={addItem} onRemove={removeItem} onClear={clearCart}
          onOrder={() => { setShowCart(false); setScreen("confirm"); }}
        />
      )}
    </div>
  );
}
