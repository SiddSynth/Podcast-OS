"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { Upload, Trash2, Eye, AlertTriangle, FileText } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { CURATED_DEMO_EPISODE } from "@/lib/curatedDemo";
import { useEpisode } from "@/lib/episodeContext";

interface KnowledgeBase {
  id: number;
  name: string;
  description?: string | null;
  documents: { id: number; name: string; status: string; file_type: string; file_size: number; chunk_count: number; error_message?: string | null; is_sample?: boolean }[];
}

interface UploadFormats {
  supported_extensions: string[];
  max_file_size_mb: number;
}

export default function KnowledgeBasePage() {
  const { health } = useEpisode();
  const sampleOnly = health.runtime === "public-demo" && health.reachable;
  const privateAvailable = health.runtime === "private" && health.reachable;
  const checkingHealth = !health.runtime && !health.message;
  const [kbs, setKbs] = useState<KnowledgeBase[]>([]);
  const [activeKbId, setActiveKbId] = useState<number | null>(null);
  const [formatsInfo, setFormatsInfo] = useState<{ supported_extensions: string[]; max_file_size_mb: number }>({
    supported_extensions: ["csv", "docx", "markdown", "md", "pdf", "srt", "txt", "vtt"],
    max_file_size_mb: 10,
  });
  const [collectionStatus, setCollectionStatus] = useState<"loading" | "ready" | "unavailable">("loading");
  const [uploading, setUploading] = useState(false);
  const [deletingDocId, setDeletingDocId] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = useState<{ name: string; status: string; error_message?: string; preview: string } | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  const loadKbs = useCallback(async () => {
    try {
      const [list, fmts] = await Promise.all([
        apiFetch<KnowledgeBase[]>("/kb"),
        apiFetch<UploadFormats>("/kb/formats").catch(() => null),
      ]);
      setKbs(list);
      setActiveKbId((id) => id ?? list[0]?.id ?? null);
      if (fmts?.supported_extensions) {
        setFormatsInfo(fmts);
      }
      setCollectionStatus("ready");
    } catch (err) {
      setCollectionStatus("unavailable");
      setErrorMsg(err instanceof Error ? err.message : "Could not load Knowledge Base from backend.");
    }
  }, []);

  useEffect(() => {
    if (privateAvailable) void Promise.resolve().then(loadKbs);
  }, [privateAvailable, loadKbs]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (previewDoc && !dialog.open) dialog.showModal();
    if (!previewDoc && dialog.open) dialog.close();
  }, [previewDoc]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!privateAvailable || !file || activeKbId === null || deletingDocId !== null) return;
    e.target.value = "";

    const ext = file.name.split(".").pop()?.toLowerCase() || "";
    if (!formatsInfo.supported_extensions.includes(ext)) {
      setErrorMsg(`Unsupported format '.${ext}'. Allowed: ${formatsInfo.supported_extensions.map((x) => `.${x}`).join(", ")}.`);
      return;
    }
    if (file.size > formatsInfo.max_file_size_mb * 1024 * 1024) {
      setErrorMsg(`File exceeds the ${formatsInfo.max_file_size_mb} MB limit.`);
      return;
    }

    setUploading(true);
    setErrorMsg(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      await apiFetch(`/kb/${activeKbId}/upload`, {
        method: "POST",
        body: fd,
      });
      await loadKbs();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Document upload failed.");
    } finally {
      setUploading(false);
    }
  };

  const openPreview = async (docId: number) => {
    try {
      const data = await apiFetch<{ name: string; status: string; preview: string }>("/kb/document/" + docId + "/preview");
      setPreviewDoc(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not load document preview.");
    }
  };

  useEffect(() => {
    if (!privateAvailable) return;
    const id = new URLSearchParams(window.location.search).get("document");
    if (id && /^\d+$/.test(id)) void Promise.resolve().then(() => openPreview(Number(id)));
  }, [privateAvailable]);

  const deleteDoc = async (docId: number) => {
    if (!privateAvailable || uploading || deletingDocId !== null) return;
    setDeletingDocId(docId);
    setErrorMsg(null);
    try {
      await apiFetch(`/kb/document/${docId}`, { method: "DELETE" });
      setKbs((current) => current.map((kb) => ({
        ...kb, documents: kb.documents.filter((doc) => doc.id !== docId),
      })));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not delete document.");
    } finally {
      setDeletingDocId(null);
    }
  };

  const activeKb = privateAvailable ? kbs.find((k) => k.id === activeKbId) || kbs[0] : undefined;

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl sm:text-3xl font-extrabold text-[#232326]">Knowledge Base</h1>
          <p className="text-sm text-[#686872] mt-1">
            {sampleOnly ? "Inspect the bundled fictional transcript." : "Upload documents to the private installation for local passage search."}
          </p>
        </div>

        {privateAvailable && <label className="btn-pink px-4 py-2.5 rounded-xl text-xs font-semibold inline-flex items-center gap-2 cursor-pointer shrink-0">
          <Upload className="w-4 h-4" />
          <span>{uploading ? "Extracting & Indexing..." : "Upload Document"}</span>
          <input
            type="file"
            aria-label="Upload document file"
            accept={formatsInfo.supported_extensions.map((e) => `.${e}`).join(",")}
            onChange={handleUpload}
            disabled={uploading || deletingDocId !== null || !activeKb}
            className="hidden"
          />
        </label>}
      </div>

      {/* Supported Formats & Limits */}
      {privateAvailable && <div className="bg-[#FFFFFF] border border-[#E2E2E8] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-semibold text-[#232326]">Supported formats:</span>
          {formatsInfo.supported_extensions.map((ext) => (
            <span key={ext} className="font-mono px-2 py-0.5 rounded bg-[#F4F4F6] border border-[#E2E2E8] text-[#232326]">
              .{ext}
            </span>
          ))}
        </div>
        <span className="font-mono text-[#686872]">Max file size: {formatsInfo.max_file_size_mb} MB</span>
      </div>}

      {errorMsg && (
        <div role="alert" className="p-4 rounded-2xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B] flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Collections */}
        <aside className="lg:col-span-4 bg-[#FFFFFF] border border-[#E2E2E8] rounded-2xl p-5 space-y-3">
          <h2 className="font-heading text-sm font-bold text-[#232326]">Collections</h2>
          {sampleOnly ? (
            <p className="text-xs text-[#686872]">Sample-only demo. Private collections are available in a local installation.</p>
          ) : checkingHealth || (privateAvailable && collectionStatus === "loading") ? (
            <p className="text-xs text-[#686872]">Loading collections...</p>
          ) : !privateAvailable || collectionStatus === "unavailable" ? (
            <p role="status" className="text-xs text-[#686872]">Backend unavailable. The bundled transcript preview is still available.</p>
          ) : kbs.length === 0 ? (
            <p className="text-xs text-[#686872]">No collections yet.</p>
          ) : (
            <div className="space-y-2">
              {kbs.map((kb) => (
                <button
                  key={kb.id}
                  type="button"
                  onClick={() => setActiveKbId(kb.id)}
                  className={`w-full text-left p-3.5 rounded-xl border transition-colors ${
                    activeKb?.id === kb.id
                      ? "border-[#F43F85] bg-[#FDF2F7]"
                      : "border-[#E2E2E8] bg-[#F4F4F6]"
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-semibold text-[#232326]">
                    <span>{kb.name}</span>
                    <span className="font-mono text-[#686872]">{(kb.documents || []).length} docs</span>
                  </div>
                  {kb.description && <p className="text-[11px] text-[#686872] mt-1">{kb.description}</p>}
                </button>
              ))}
            </div>
          )}

          {/* Bundled Sample Reference */}
          <div className="pt-3 border-t border-[#E2E2E8]">
            <button
              type="button"
              onClick={() =>
                setPreviewDoc({
                  name: `${CURATED_DEMO_EPISODE.title} (Curated Sample)`,
                  status: "sample",
                  preview: CURATED_DEMO_EPISODE.raw_transcript || "",
                })
              }
              className="w-full text-left p-3 rounded-xl bg-[#FFF1EC] border border-[#FFD3C4] text-xs space-y-1"
            >
              <div className="font-semibold text-[#A83812]">Inspect Curated Demo Transcript</div>
              <div className="text-[11px] text-[#686872]">Ep. 014 — Maya Nair (fictional sample)</div>
            </button>
          </div>
        </aside>

        {/* Uploaded Documents List */}
        {privateAvailable && <section className="lg:col-span-8 bg-[#FFFFFF] border border-[#E2E2E8] rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-[#E2E2E8] pb-3">
            <h2 className="font-heading text-base font-bold text-[#232326]">
              Session Documents ({activeKb?.documents?.length || 0})
            </h2>
            <span className="text-xs text-[#686872]">Isolated per session</span>
          </div>

          {(!activeKb?.documents || activeKb.documents.length === 0) ? (
            <div className="py-10 text-center space-y-2">
              <FileText className="w-6 h-6 text-[#686872] mx-auto" />
              <p className="text-sm font-medium text-[#232326]">No documents uploaded in this session</p>
              <p className="text-xs text-[#686872] max-w-md mx-auto">
                Upload a transcript, show notes PDF, or DOCX brief above to extract text and index it for PodcastGPT search.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#E2E2E8]">
              {activeKb.documents.map((doc) => (
                <div key={doc.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] uppercase px-1.5 py-0.5 rounded bg-[#F4F4F6] border border-[#E2E2E8] text-[#232326]">
                        {doc.file_type}
                      </span>
                      <span className="text-sm font-semibold text-[#232326] truncate">{doc.name}</span>
                      <span
                        className={`text-[11px] px-2 py-0.5 rounded font-medium ${
                          doc.status === "processed"
                            ? "bg-[#ECFDF5] text-[#065F46]"
                            : "bg-[#FEF2F2] text-[#991B1B]"
                        }`}
                      >
                        {doc.status}
                      </span>
                    </div>
                    <div className="text-xs font-mono text-[#686872] flex items-center gap-3">
                      <span>{(doc.file_size / 1024).toFixed(1)} KB</span>
                      <span>•</span>
                      <span>{doc.chunk_count} indexed chunks</span>
                    </div>
                    {doc.error_message && (
                      <p className="text-xs text-[#991B1B]">{doc.error_message}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => openPreview(doc.id)}
                      className="btn-surface px-3 py-1.5 rounded-lg text-xs inline-flex items-center gap-1"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Inspect</span>
                    </button>
                    {!doc.is_sample && (
                      <button
                        type="button"
                        disabled={uploading || deletingDocId !== null}
                        onClick={() => deleteDoc(doc.id)}
                        aria-label={`Delete ${doc.name}`}
                        className="p-1.5 rounded-lg border border-[#E2E2E8] text-[#686872] hover:text-[#991B1B]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>}
      </div>

      {/* Native Preview Dialog */}
      <dialog
        ref={dialogRef}
        onClose={() => setPreviewDoc(null)}
        aria-labelledby="kb-preview-title"
        className="m-auto w-full max-w-2xl rounded-2xl bg-[#FFFFFF] border border-[#E2E2E8] p-0 shadow-2xl"
      >
        {previewDoc && (
          <div className="p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#E2E2E8] pb-3">
              <h2 id="kb-preview-title" className="font-heading text-base font-bold text-[#232326]">
                {previewDoc.name}
              </h2>
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                className="px-2.5 py-1 rounded-lg border border-[#E2E2E8] text-xs text-[#686872]"
              >
                Close
              </button>
            </div>
            {previewDoc.error_message ? (
              <div className="p-4 rounded-xl bg-[#FEF2F2] text-xs text-[#991B1B]">{previewDoc.error_message}</div>
            ) : (
              <pre className="p-4 rounded-xl bg-[#F4F4F6] border border-[#E2E2E8] text-xs font-mono text-[#232326] max-h-80 overflow-y-auto whitespace-pre-wrap leading-relaxed">
                {previewDoc.preview}
              </pre>
            )}
          </div>
        )}
      </dialog>
    </div>
  );
}
