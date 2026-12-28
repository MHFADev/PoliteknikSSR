"use client";

import { useState, useEffect, useCallback } from "react";
import { getStudentDocuments, markAsRead, toggleKeepDocument } from "@/actions/documents";
import type { PrakerinRecapData } from "@/actions/documents";
import dynamic from "next/dynamic";

// Modal viewer hanya dimuat saat dokumen dibuka, bukan di semua route siswa.
const PDFViewerModal = dynamic(
  () => import("./PDFViewerModal").then((m) => m.PDFViewerModal),
  {
    ssr: false,
    loading: () => (
    <div aria-busy="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 text-white text-sm">
      Memuat…
    </div>
  ),
  },
);

interface Document {
  id: string;
  type: "certificate" | "prakerin_recap";
  fileUrl: string | null;
  fileName: string | null;
  gradeData: PrakerinRecapData | null;
  isRead: boolean;
  isKept: boolean;
  createdAt: string;
  expiresAt: string;
}

function downloadFileWithBlob(url: string, filename: string) {
  const downloadUrl = `/api/download-document?url=${encodeURIComponent(url)}&filename=${encodeURIComponent(filename)}`;
  const a = document.createElement('a');
  a.href = downloadUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export function StudentDocumentPopup() {
  const [docs, setDocs] = useState<Document[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAll, setShowAll] = useState(false);
  const [viewDoc, setViewDoc] = useState<Document | null>(null);

  const load = useCallback(async () => {
    const data = await getStudentDocuments();
    setDocs(data);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const unread = docs.filter((d) => !d.isRead);
  const visible = showAll ? docs : docs.slice(0, 1);

  if (loading || unread.length === 0) return null;

  const formatDate = (d: string) => {
    return new Date(d).toLocaleDateString("id-ID", {
      day: "numeric", month: "short", year: "numeric",
    });
  };

  const openDocument = async (doc: Document) => {
    await markAsRead(doc.id);
    setViewDoc(doc);
    load();
  };

  const dismissDocument = async (docId: string) => {
    await markAsRead(docId);
    load();
  };

  const handleKeep = async (docId: string) => {
    await toggleKeepDocument(docId, true);
    load();
  };

  return (
    <>
      {viewDoc && (
        <PDFViewerModal
          url={viewDoc.fileUrl}
          title={viewDoc.fileName || (viewDoc.type === "certificate" ? "Sertifikat PKL" : "Rekap Prakerin")}
          gradeData={viewDoc.gradeData}
          fileName={viewDoc.fileName || undefined}
          onClose={() => setViewDoc(null)}
        />
      )}

      {unread.length > 0 && (
        <div className="fixed bottom-[calc(80px+env(safe-area-inset-bottom,0px))] right-4 z-40 flex w-[calc(100vw-32px)] max-w-sm flex-col gap-2 lg:bottom-4">
          {visible.map((doc) => (
            <div key={doc.id} className="bg-white rounded-lg shadow-lg border border-[#2563eb]/25 p-4 animate-slide-up">
              <div className="flex items-start justify-between mb-2">
                <div>
                  <span className={`inline-block text-xs font-semibold px-2 py-0.5 rounded-full mb-1 ${
                    doc.type === "certificate"
                      ? "bg-orange-100 text-orange-700"
                      : "bg-[#dbeafe] text-[#1d4ed8]"
                  }`}>
                    {doc.type === "certificate" ? "Sertifikat PKL" : "Rekap Prakerin"}
                  </span>
                  <h4 className="text-sm font-semibold text-slate-800">
                    {doc.fileName || (doc.type === "certificate" ? "Sertifikat PKL" : "Rekap Prakerin")}
                  </h4>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Dikirim: {formatDate(doc.createdAt)}
                    {!doc.isKept && ` · Berlaku hingga ${formatDate(doc.expiresAt)}`}
                  </p>
                </div>
                <button type="button" aria-label="Tutup pemberitahuan dokumen" onClick={() => dismissDocument(doc.id)} className="flex h-11 w-11 shrink-0 items-center justify-center text-slate-500 hover:text-slate-700 text-lg leading-none">&times;</button>
              </div>

              <div className="flex gap-2">
                <button
                  onClick={() => openDocument(doc)}
                  className="min-h-[44px] flex-1 px-3 py-2 bg-[#2563eb] text-white text-sm font-semibold rounded-md hover:bg-[#1d4ed8] transition-colors"
                >
                  {doc.fileUrl ? "Lihat & Download" : "Lihat & Cetak"}
                </button>
                {!doc.isKept && (
                  <button
                    onClick={() => handleKeep(doc.id)}
                    className="min-h-[44px] px-3 py-2 border border-slate-300 text-slate-700 text-sm font-semibold rounded-md hover:bg-slate-50 transition-colors"
                  >
                    Simpan
                  </button>
                )}
              </div>
            </div>
          ))}
          {docs.length > 1 && !showAll && (
            <button
              onClick={() => setShowAll(true)}
              className="min-h-[44px] text-sm text-[#1d4ed8] hover:text-[#2563eb] font-medium text-center bg-white/90 rounded-md py-2 shadow-sm border border-[#2563eb]/25"
            >
              +{docs.length - 1} dokumen lainnya
            </button>
          )}
        </div>
      )}
    </>
  );
}
