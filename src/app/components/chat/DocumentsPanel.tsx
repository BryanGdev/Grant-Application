"use client";

import { useEffect, useReducer, useState } from "react";
import { Trash2, FileText, Loader } from "lucide-react";

interface Document {
  id: string;
  original_filename: string;
  s3_key: string;
  s3_bucket: string;
  document_type: string;
  file_size: number;
  content_summary: string;
  created_at: string;
}

interface DocumentsPanelProps {
  conversationId: string;
  userId?: string;
  organizationId?: string;
}

export function DocumentsPanel({
  conversationId,
  userId,
  organizationId,
}: DocumentsPanelProps) {
  const [result, setResult] = useState<{ key: string; documents: Document[]; error: string }>({ key: "", documents: [], error: "" });
  const [revision, reload] = useReducer((value: number) => value + 1, 0);
  const [actionError, setActionError] = useState("");
  const requestKey = JSON.stringify([conversationId, userId, organizationId, revision]);
  const isLoading = result.key !== requestKey;
  const documents = isLoading ? [] : result.documents;

  useEffect(() => {
    let active = true;
    async function loadDocuments() {
      try {
        const res = await fetch(
          `/api/ai/conversations/${conversationId}/documents`,
          {
            headers: {
              "x-user-id": userId || "anonymous",
              "x-org-id": organizationId || "default-org",
            },
          }
        );

        if (!res.ok) throw new Error("Could not load document records.");
        const data = await res.json();
        if (active) setResult({ key: requestKey, documents: data.documents, error: "" });
      } catch (error) {
        console.error("Failed to load documents:", error);
        if (active) setResult({ key: requestKey, documents: [], error: "Could not load document records. Please try again." });
      }
    }
    void loadDocuments();
    return () => { active = false; };
  }, [conversationId, userId, organizationId, requestKey]);

  async function deleteDocument(documentId: string) {
    if (!confirm("Remove this document record? This does not delete any file from storage.")) return;

    try {
      setActionError("");
      const res = await fetch(
        `/api/ai/conversations/${conversationId}/documents?documentId=${documentId}`,
        {
          method: "DELETE",
          headers: {
            "x-user-id": userId || "anonymous",
            "x-org-id": organizationId || "default-org",
          },
        }
      );

      if (!res.ok) throw new Error("Could not remove the document record.");
      reload();
    } catch (error) {
      console.error("Failed to delete document:", error);
      setActionError("Could not remove the document record. Please try again.");
    }
  }

  const formatFileSize = (bytes: number) => {
    if (bytes === 0) return "0 Bytes";
    const k = 1024;
    const sizes = ["Bytes", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return Math.round((bytes / Math.pow(k, i)) * 100) / 100 + " " + sizes[i];
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader size={32} className="animate-spin text-blue-400" />
      </div>
    );
  }

  return (
    <div className="bg-gray-800 rounded-lg overflow-hidden">
      <p className="p-4 text-sm text-gray-200">
        Assistant document storage is not available. Earlier upload attempts may have created records without storing files; records do not confirm a file was stored. Use Grant discovery to analyze an opportunity file.
      </p>
      {(result.error || actionError) && <p role="alert" className="p-4 text-red-300">{result.error || actionError}</p>}
      {result.error && <button className="px-4 text-sm underline" onClick={reload}>Retry</button>}

      {/* Documents List */}
      {!result.error && documents.length === 0 ? (
        <div className="text-center py-8 text-gray-400">
          <FileText size={32} className="mx-auto mb-2 opacity-50" />
          <p className="text-sm">No document records</p>
        </div>
      ) : documents.length > 0 ? (
        <div className="divide-y divide-gray-700">
          {documents.map((doc) => (
            <div key={doc.id} className="p-4 hover:bg-gray-750 transition">
              <div className="flex items-start gap-3">
                <FileText size={20} className="text-blue-400 mt-1 flex-shrink-0" />
                <div className="flex-1 min-w-0">
                  <h3 className="font-semibold text-white truncate">
                    {doc.original_filename}
                  </h3>
                  <p className="text-xs text-gray-400">
                    {formatFileSize(doc.file_size)} •{" "}
                    {new Date(doc.created_at).toLocaleDateString()}
                  </p>
                  {doc.content_summary && (
                    <p className="text-sm text-gray-300 mt-2 line-clamp-2">
                      {doc.content_summary}
                    </p>
                  )}
                </div>
                <button
                  onClick={() => deleteDocument(doc.id)}
                  className="p-2 hover:bg-red-600 hover:bg-opacity-20 rounded transition text-red-400"
                  title="Remove document record"
                >
                  <Trash2 size={18} />
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
