import { useState, useRef, useEffect } from "react";
import { usePortalStore } from "../../store/portalStore";

interface ChatMessage {
  id: string;
  sender: "customer" | "support";
  text: string;
  time: string;
}

export default function StorefrontChatWidget() {
  const customer = usePortalStore((s) => s.customer);
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "1",
      sender: "support",
      text: "Hello! Welcome to NSYU Online Store. How can we help you today? Ask us anything about products, delivery slots, or your orders! 😊",
      time: "Just now",
    },
  ]);
  const [inputText, setInputText] = useState("");
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, isOpen]);

  const handleSend = (textToSend?: string) => {
    const text = (textToSend || inputText).trim();
    if (!text) return;

    const userMsg: ChatMessage = {
      id: String(Date.now()),
      sender: "customer",
      text,
      time: new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }),
    };

    setMessages((prev) => [...prev, userMsg]);
    if (!textToSend) setInputText("");

    // Automated smart assistant response
    setTimeout(() => {
      let reply = "Thank you for reaching out! Our shop manager has been notified and will reply shortly.";
      const lower = text.toLowerCase();

      if (lower.includes("order") || lower.includes("track")) {
        reply = "You can track your live orders with step-by-step dispatch updates anytime under 'My Orders' in your Customer Portal. You'll also receive an SMS/WhatsApp with your delivery OTP!";
      } else if (lower.includes("delivery") || lower.includes("slot")) {
        reply = "We offer Morning (9 AM-1 PM), Afternoon (1 PM-5 PM), Evening (5 PM-9 PM), and ⚡ 2-Hour Express Delivery options at checkout!";
      } else if (lower.includes("pickup") || lower.includes("store")) {
        reply = "Yes! You can choose 'Store Pickup' at checkout to reserve your items online and pick them up at the counter with 0 delivery fee.";
      } else if (lower.includes("credit") || lower.includes("khata") || lower.includes("udhaar")) {
        reply = "Registered customers can pay via Shop Khata (digital udhaar) upon merchant authorization, or redeem Digital Gift Cards & Loyalty Points at checkout.";
      }

      const botMsg: ChatMessage = {
        id: String(Date.now() + 1),
        sender: "support",
        text: reply,
        time: new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }),
      };
      setMessages((prev) => [...prev, botMsg]);
    }, 800);
  };

  const handleQuickChip = (chipText: string) => {
    handleSend(chipText);
  };

  return (
    <>
      {/* Floating Chat Trigger Button */}
      {!isOpen && (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] right-4 md:bottom-6 md:right-6 z-40 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs px-4 py-3 rounded-full shadow-lg hover:shadow-xl transition-all duration-200 flex items-center gap-2 group animate-scale-in"
          title="Live Store Support & Inquiries"
        >
          <span className="text-base group-hover:scale-110 transition-transform">💬</span>
          <span className="hidden sm:inline">Chat with Shop</span>
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-300 animate-pulse" />
        </button>
      )}

      {/* Floating Chat Box Panel */}
      {isOpen && (
        <div className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] right-4 md:bottom-6 md:right-6 z-50 w-[92vw] sm:w-[380px] h-[520px] max-h-[72vh] md:max-h-[85vh] bg-white rounded-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden animate-scale-in">
          {/* Header */}
          <div className="bg-gradient-to-r from-emerald-700 to-teal-800 text-white p-4 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-white/20 backdrop-blur-xs flex items-center justify-center font-bold text-lg">
                🛍️
              </div>
              <div>
                <h4 className="font-bold text-xs text-white">NSYU Store Assistant</h4>
                <p className="text-[10.5px] text-emerald-100 flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-emerald-300 animate-pulse" />
                  <span>Online · Typically replies in seconds</span>
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="text-white/80 hover:text-white p-1 rounded-lg hover:bg-white/10 text-sm font-bold"
            >
              ✕
            </button>
          </div>

          {/* Quick FAQ Chips */}
          <div className="bg-slate-50 border-b border-slate-100 p-2.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
            {[
              "📦 Track my order",
              "⏱️ Delivery slots",
              "🏪 Store pickup",
              "💳 Pay later on khata",
            ].map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => handleQuickChip(chip)}
                className="px-2.5 py-1 rounded-full bg-white border border-slate-200 hover:border-emerald-500 text-slate-700 hover:text-emerald-800 text-[11px] font-semibold whitespace-nowrap shadow-2xs transition"
              >
                {chip}
              </button>
            ))}
          </div>

          {/* Messages Timeline */}
          <div className="flex-1 p-3.5 space-y-3 overflow-y-auto bg-slate-50/50">
            {messages.map((m) => {
              const isMe = m.sender === "customer";
              return (
                <div
                  key={m.id}
                  className={`flex flex-col ${isMe ? "items-end" : "items-start"}`}
                >
                  <div
                    className={`max-w-[82%] p-3 rounded-2xl text-xs leading-relaxed ${
                      isMe
                        ? "bg-emerald-600 text-white rounded-br-xs"
                        : "bg-white text-slate-800 border border-slate-200/80 rounded-bl-xs shadow-2xs"
                    }`}
                  >
                    {m.text}
                  </div>
                  <span className="text-[10px] text-slate-400 mt-1 px-1">
                    {m.time}
                  </span>
                </div>
              );
            })}
            <div ref={messagesEndRef} />
          </div>

          {/* Bottom Message Input & WhatsApp Trigger */}
          <div className="p-3 bg-white border-t border-slate-100 space-y-2 shrink-0">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSend();
              }}
              className="flex items-center gap-1.5"
            >
              <input
                type="text"
                placeholder={customer ? "Type your inquiry..." : "Type your inquiry..."}
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                className="flex-1 px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs outline-none focus:border-emerald-600 focus:bg-white transition"
              />
              <button
                type="submit"
                disabled={!inputText.trim()}
                className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white font-bold text-xs rounded-xl shadow-xs transition"
              >
                Send
              </button>
            </form>

            {/* Direct WhatsApp Option */}
            <div className="pt-1 flex items-center justify-between text-[11px] text-slate-500">
              <span>Need human assistance?</span>
              <a
                href="https://wa.me/?text=Hello%20NSYU%20Store%2C%20I%20have%20an%20inquiry%20regarding%20products."
                target="_blank"
                rel="noreferrer"
                className="font-bold text-emerald-700 hover:underline flex items-center gap-1"
              >
                <span>💬 WhatsApp Support</span>
              </a>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
