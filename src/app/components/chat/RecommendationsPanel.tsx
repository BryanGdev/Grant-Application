"use client";

import { useEffect, useReducer, useState } from "react";
import { Star, ExternalLink, Calendar, DollarSign, Loader, Eye } from "lucide-react";

interface Recommendation {
  id: string;
  grant_id: string;
  title: string;
  agency: string;
  estimated_funding: string;
  deadline: string;
  match_score: number;
  match_analysis: Record<string, unknown> | null;
  status: "pending" | "interested" | "applied" | "awarded";
  created_at: string;
}

interface RecommendationsProps {
  conversationId: string;
  userId?: string;
  organizationId?: string;
}

export function RecommendationsPanel({
  conversationId,
  userId,
  organizationId,
}: RecommendationsProps) {
  const [result, setResult] = useState<{ key: string; recommendations: Recommendation[]; error: string }>({ key: "", recommendations: [], error: "" });
  const [statusFilter, setStatusFilter] = useState<string | null>(null);
  const [selectedRecommendation, setSelectedRecommendation] =
    useState<Recommendation | null>(null);
  const [actionError, setActionError] = useState("");
  const [revision, reload] = useReducer((value: number) => value + 1, 0);

  const requestKey = JSON.stringify([conversationId, statusFilter, userId, organizationId, revision]);
  const isLoading = result.key !== requestKey;
  const recommendations = isLoading ? [] : result.recommendations;
  useEffect(() => {
    let active = true;
    async function loadRecommendations() {
      try {
        let url = `/api/ai/conversations/${conversationId}/recommendations`;
        if (statusFilter) {
          url += `?status=${statusFilter}`;
        }

        const res = await fetch(url, {
          headers: {
            "x-user-id": userId || "anonymous",
            "x-org-id": organizationId || "default-org",
          },
        });

        if (!res.ok) throw new Error("Could not load recommendations.");
        const data = await res.json();
        if (active) setResult({ key: requestKey, recommendations: data.recommendations, error: "" });
      } catch (error) {
        console.error("Failed to load recommendations:", error);
        if (active) setResult({ key: requestKey, recommendations: [], error: "Could not load recommendations. Please try again." });
      }
    }
    void loadRecommendations();
    return () => { active = false; };
  }, [conversationId, statusFilter, userId, organizationId, requestKey]);

  async function updateStatus(
    recommendationId: string,
    newStatus: string
  ) {
    try {
      setActionError("");
      const res = await fetch(
        `/api/ai/conversations/${conversationId}/recommendations?recommendationId=${recommendationId}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            "x-user-id": userId || "anonymous",
            "x-org-id": organizationId || "default-org",
          },
          body: JSON.stringify({ status: newStatus }),
        }
      );

      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Could not update the recommendation.");
      setResult((prev) => ({
        ...prev,
        recommendations: prev.recommendations.map((r) =>
          r.id === recommendationId ? data.recommendation : r
        ),
      }));
    } catch (error) {
      console.error("Failed to update recommendation:", error);
      setActionError(error instanceof Error ? error.message : "Could not update the recommendation.");
    }
  }

  const getScoreColor = (score: number) => {
    if (score >= 80) return "text-green-400";
    if (score >= 60) return "text-yellow-400";
    return "text-red-400";
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case "awarded":
        return "bg-green-900 text-green-200";
      case "applied":
        return "bg-blue-900 text-blue-200";
      case "interested":
        return "bg-yellow-900 text-yellow-200";
      default:
        return "bg-gray-700 text-gray-200";
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader size={32} className="animate-spin text-blue-400" />
      </div>
    );
  }

  if (result.error) {
    return <div className="p-4 text-red-300"><p role="alert">{result.error}</p><button className="underline" onClick={reload}>Retry</button></div>;
  }

  return (
    <div className="bg-gray-800 rounded-lg overflow-hidden">
      {actionError && <p role="alert" className="p-4 text-red-300">{actionError}</p>}
      <p className="px-4 pt-3 text-xs text-gray-300">Previous applied or awarded labels are unverified. Record evidence in the opportunity pipeline instead.</p>
      {/* Filter Buttons */}
      <div className="p-4 border-b border-gray-700 flex gap-2 overflow-x-auto">
        {[
          { label: "All", value: null },
          { label: "Pending", value: "pending" },
          { label: "Interested", value: "interested" },
          { label: "Applied", value: "applied" },
          { label: "Awarded", value: "awarded" },
        ].map((filter) => (
          <button
            key={filter.value}
            onClick={() => setStatusFilter(filter.value)}
            className={`px-3 py-1 rounded text-sm whitespace-nowrap transition ${
              statusFilter === filter.value
                ? "bg-blue-600 text-white"
                : "bg-gray-700 text-gray-300 hover:bg-gray-600"
            }`}
          >
            {filter.label}
          </button>
        ))}
      </div>

      {recommendations.length === 0 && (
        <div className="text-center py-12 text-gray-400">
          <Star size={48} className="mx-auto mb-4 opacity-50" />
          <p>{statusFilter ? "No recommendations with this status" : "No recommendations yet"}</p>
        </div>
      )}

      {/* Recommendations List */}
      <div className="max-h-96 overflow-y-auto">
        {recommendations.map((rec) => (
          <div
            key={rec.id}
            className="p-4 border-b border-gray-700 hover:bg-gray-750 transition cursor-pointer"
            onClick={() => setSelectedRecommendation(rec)}
          >
            <div className="flex items-start justify-between mb-2">
              <div className="flex-1">
                <h3 className="font-semibold text-white mb-1">{rec.title}</h3>
                <p className="text-sm text-gray-400">{rec.agency}</p>
              </div>
              <div className="text-right ml-4">
                <div className={`text-2xl font-bold ${getScoreColor(rec.match_score)}`}>
                  {rec.match_score}%
                </div>
                <p className="text-xs text-gray-400">Match</p>
              </div>
            </div>

            <div className="flex gap-4 text-sm text-gray-400 mb-3">
              {rec.estimated_funding && (
                <div className="flex items-center gap-1">
                  <DollarSign size={14} />
                  {rec.estimated_funding}
                </div>
              )}
              {rec.deadline && (
                <div className="flex items-center gap-1">
                  <Calendar size={14} />
                  {new Date(rec.deadline).toLocaleDateString()}
                </div>
              )}
            </div>

            <div className="flex gap-2">
              <select
                value={rec.status}
                onChange={(e) => updateStatus(rec.id, e.target.value)}
                onClick={(e) => e.stopPropagation()}
                className={`text-xs px-2 py-1 rounded ${getStatusColor(rec.status)} bg-opacity-50 cursor-pointer`}
              >
                <option value="pending">Pending</option>
                <option value="interested">Interested</option>
                <option value="applied" disabled>Applied (unverified)</option>
                <option value="awarded" disabled>Awarded (unverified)</option>
              </select>
              <button className="text-xs px-2 py-1 rounded bg-gray-700 hover:bg-gray-600 flex items-center gap-1">
                <Eye size={14} />
                Details
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Detail Panel */}
      {selectedRecommendation && (
        <div className="p-4 bg-gray-700 border-t border-gray-600">
          <div className="flex justify-between items-start mb-3">
            <h2 className="font-bold text-white">
              {selectedRecommendation.title}
            </h2>
            <button
              onClick={() => setSelectedRecommendation(null)}
              className="text-gray-400 hover:text-white"
            >
              ✕
            </button>
          </div>

          {selectedRecommendation.match_analysis && (
            <div className="text-sm text-gray-300 space-y-2">
              {typeof selectedRecommendation.match_analysis === "object" &&
                Object.entries(
                  selectedRecommendation.match_analysis
                ).map(([key, value]) => (
                  <div key={key}>
                    <p className="font-semibold text-gray-200">
                      {key.replace(/_/g, " ")}:
                    </p>
                    <p className="text-gray-400">
                      {String(value).substring(0, 200)}...
                    </p>
                  </div>
                ))}
            </div>
          )}

          <a
            href={`https://grants.gov/search-results?search_text=${selectedRecommendation.grant_id}`}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 inline-flex items-center gap-2 text-blue-400 hover:text-blue-300"
          >
            View on Grants.gov <ExternalLink size={14} />
          </a>
        </div>
      )}
    </div>
  );
}
