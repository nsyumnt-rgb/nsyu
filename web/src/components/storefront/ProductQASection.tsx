import { useEffect, useState } from "react";
import {
  getProductQuestions,
  askProductQuestion,
  upvoteProductQuestion,
  type ProductQuestionItem,
} from "../../api/marketplace";
import { usePortalStore } from "../../store/portalStore";

interface ProductQASectionProps {
  productId: number;
  shopId: number;
  productName: string;
}

export default function ProductQASection({ productId, shopId, productName }: ProductQASectionProps) {
  const customer = usePortalStore((s) => s.customer);

  const [questions, setQuestions] = useState<ProductQuestionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [askModalOpen, setAskModalOpen] = useState(false);
  const [questionText, setQuestionText] = useState("");
  const [askerName, setAskerName] = useState(customer?.name || "");
  const [submitting, setSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [searchFilter, setSearchFilter] = useState("");

  const loadQuestions = async () => {
    try {
      const data = await getProductQuestions(productId);
      setQuestions(data);
    } catch {
      setQuestions([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadQuestions();
  }, [productId]);

  const handleAskSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!questionText.trim()) return;

    setSubmitting(true);
    setStatusMsg(null);
    try {
      await askProductQuestion(productId, {
        question: questionText.trim(),
        customerName: askerName.trim() || undefined,
        shopId,
      });
      setStatusMsg({ ok: true, text: "Your question has been posted successfully!" });
      setQuestionText("");
      setTimeout(() => {
        setAskModalOpen(false);
        setStatusMsg(null);
      }, 1500);
      loadQuestions();
    } catch (err: any) {
      setStatusMsg({ ok: false, text: err.response?.data?.message || "Failed to submit question" });
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpvote = async (qId: number) => {
    try {
      const res = await upvoteProductQuestion(qId);
      setQuestions((prev) =>
        prev.map((q) => (q.id === qId ? { ...q, upvotes: res.upvotes } : q))
      );
    } catch {
      // ignore
    }
  };

  const filteredQuestions = questions.filter(
    (q) =>
      q.question.toLowerCase().includes(searchFilter.toLowerCase()) ||
      (q.answer && q.answer.toLowerCase().includes(searchFilter.toLowerCase()))
  );

  return (
    <div className="card p-5 sm:p-7 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xl">💬</span>
            <h3 className="text-lg font-bold text-navy-950">Customer Questions & Answers</h3>
            <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-700">
              {questions.length}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Have questions about {productName}? Get answers from verified store merchants and customers.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setAskModalOpen(true)}
          className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold text-xs shadow-xs transition shrink-0"
        >
          + Ask a Question
        </button>
      </div>

      {/* Filter / Search Bar */}
      {questions.length > 3 && (
        <div className="relative">
          <input
            type="text"
            value={searchFilter}
            onChange={(e) => setSearchFilter(e.target.value)}
            placeholder="Search answered questions…"
            className="input pl-9 text-xs h-10 w-full"
          />
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm">🔍</span>
        </div>
      )}

      {/* Questions List */}
      {loading ? (
        <div className="py-8 text-center text-xs text-slate-400">Loading questions…</div>
      ) : filteredQuestions.length === 0 ? (
        <div className="py-8 text-center space-y-2">
          <div className="text-3xl">❓</div>
          <p className="text-sm font-semibold text-slate-800">
            {searchFilter ? "No matching questions found" : "No questions asked yet"}
          </p>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Be the first to ask a question about {productName}! The store merchant will answer it promptly.
          </p>
          <button
            type="button"
            onClick={() => setAskModalOpen(true)}
            className="mt-2 text-xs font-bold text-brand-700 hover:underline"
          >
            Ask the first question &rarr;
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredQuestions.map((q) => (
            <div key={q.id} className="p-4 rounded-2xl bg-slate-50/70 border border-slate-200/80 space-y-3 text-xs">
              {/* Question Row */}
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-baseline gap-2">
                    <span className="font-extrabold text-navy-950 text-sm leading-snug">Q: {q.question}</span>
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Asked by <span className="font-medium text-slate-600">{q.customerName}</span> on{" "}
                    {new Date(q.createdAt).toLocaleDateString("en-IN", { month: "short", day: "numeric", year: "numeric" })}
                  </div>
                </div>

                {/* Upvote Button */}
                <button
                  type="button"
                  onClick={() => handleUpvote(q.id)}
                  className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 text-[11px] font-semibold transition shrink-0 flex items-center gap-1 shadow-2xs"
                  title="Upvote if this question was helpful"
                >
                  <span>👍</span>
                  <span>{q.upvotes > 0 ? q.upvotes : "Helpful"}</span>
                </button>
              </div>

              {/* Answer Row */}
              {q.answer ? (
                <div className="p-3 bg-white rounded-xl border border-emerald-100/80 shadow-2xs space-y-1">
                  <div className="flex items-center gap-1.5 text-emerald-800 font-bold text-[11px]">
                    <span className="w-4 h-4 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center text-[10px]">
                      ✓
                    </span>
                    <span>Answer from {q.answeredBy || "Verified Seller"}:</span>
                  </div>
                  <p className="text-slate-800 text-xs leading-relaxed pl-5 font-normal whitespace-pre-line">
                    {q.answer}
                  </p>
                  {q.answeredAt && (
                    <div className="text-[10px] text-slate-400 pl-5">
                      Answered on {new Date(q.answeredAt).toLocaleDateString("en-IN", { month: "short", day: "numeric" })}
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-[11px] text-amber-700 bg-amber-50/60 border border-amber-100 px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
                  <span>Awaiting merchant answer</span>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Ask Question Modal */}
      {askModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-navy-950/70 backdrop-blur-xs animate-fade-in" role="dialog" aria-modal="true">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-pop overflow-hidden animate-scale-in text-navy-900">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <h4 className="text-sm font-bold text-navy-950">Ask a Question</h4>
              <button
                type="button"
                onClick={() => setAskModalOpen(false)}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-100"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleAskSubmit} className="p-5 space-y-4 text-xs">
              {statusMsg && (
                <div className={`p-3 rounded-xl font-medium ${statusMsg.ok ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-rose-50 text-rose-700 border border-rose-200"}`}>
                  {statusMsg.text}
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 text-[11px] uppercase tracking-wider mb-1">
                  Product
                </label>
                <div className="font-semibold text-slate-900 truncate bg-slate-50 p-2 rounded-lg border border-slate-200">
                  {productName}
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 text-[11px] uppercase tracking-wider mb-1">
                  Your Name
                </label>
                <input
                  type="text"
                  required
                  value={askerName}
                  onChange={(e) => setAskerName(e.target.value)}
                  placeholder="e.g., Rajesh Kumar"
                  className="input h-9 text-xs w-full"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 text-[11px] uppercase tracking-wider mb-1">
                  Your Question
                </label>
                <textarea
                  required
                  rows={4}
                  value={questionText}
                  onChange={(e) => setQuestionText(e.target.value)}
                  placeholder="e.g., Does this item include manufacturer warranty? What are the dimensions?"
                  className="input p-3 text-xs w-full"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAskModalOpen(false)}
                  disabled={submitting}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || !questionText.trim()}
                  className="px-5 py-2 rounded-xl bg-brand-600 text-white font-bold hover:bg-brand-700 transition shadow-xs disabled:opacity-50"
                >
                  {submitting ? "Posting…" : "Submit Question"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
