import React, { useRef, useState } from 'react';
import { X, FileText, Image as ImageIcon, UploadCloud, Plus } from 'lucide-react';
import type { FolderColor, Material, SubjectFolder, Topic } from '../types';
import { api, ApiError } from '../lib/api';
import { FOLDER_COLOR_META, FOLDER_COLOR_OPTIONS } from '../lib/folders';
import { getOfflineBrainPreference, isOfflineBrainReady, offlineOrganizeNotes } from '../lib/offlineBrain';

interface AddMaterialModalProps {
  userId: string;
  folders: SubjectFolder[];
  defaultFolderId?: string | null;
  onCreateFolder: (name: string, color: FolderColor) => SubjectFolder;
  onClose: () => void;
  onCreated: (material: Material, topics: Topic[], folderId: string | null) => void;
}

const SAMPLE_PHYSICS_NOTES = `Newton's Laws of Motion & Momentum

First Law (Inertia): An object at rest stays at rest, and an object in motion keeps moving at constant velocity unless acted on by a net external force. Inertia depends directly on mass—heavier objects resist changes in motion more strongly.

Second Law (F = ma): The acceleration of an object is directly proportional to the net force acting on it and inversely proportional to its mass. Doubling the net force doubles acceleration; doubling the mass cuts acceleration in half.

Third Law (Action-Reaction): Whenever one object exerts a force on a second object, the second object exerts an equal and opposite force back on the first. Action-reaction pairs always act on two different objects, so they never cancel each other out.

Conservation of Momentum: Momentum equals mass times velocity (p = mv). In a closed system with no external forces, total momentum before a collision equals total momentum after the collision, whether the collision is elastic or inelastic.`;

export const AddMaterialModal: React.FC<AddMaterialModalProps> = ({
  userId,
  folders,
  defaultFolderId = null,
  onCreateFolder,
  onClose,
  onCreated,
}) => {
  const [tab, setTab] = useState<'text' | 'media'>('text');
  const [title, setTitle] = useState('');
  const [rawText, setRawText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(defaultFolderId);
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [newFolderColor, setNewFolderColor] = useState<FolderColor>('blue');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleDroppedFile = (dropped: File | undefined) => {
    if (!dropped) return;
    const name = dropped.name.toLowerCase();
    const ok =
      name.endsWith('.pdf') ||
      name.endsWith('.pptx') ||
      dropped.type === 'application/pdf' ||
      dropped.type.includes('presentation') ||
      ['image/jpeg', 'image/png', 'image/webp'].includes(dropped.type);
    if (!ok) {
      setError('Please drop a JPG, PNG, WebP photo, PDF, or PowerPoint (.pptx) file.');
      return;
    }
    setTab('media');
    setFile(dropped);
    setError(null);
  };

  const handleQuickCreateFolder = () => {
    const clean = newFolderName.trim();
    if (!clean) return;
    const created = onCreateFolder(clean, newFolderColor);
    setSelectedFolderId(created.id);
    setNewFolderName('');
    setNewFolderColor('blue');
    setCreatingFolder(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (tab === 'text') {
        const { preferOffline } = getOfflineBrainPreference();
        const useLocal = (preferOffline && isOfflineBrainReady()) || !navigator.onLine;

        if (useLocal) {
          if (!isOfflineBrainReady() && !navigator.onLine) {
            throw new ApiError(
              "You're offline! Turn on Offline Mode in Settings while on Wi-Fi to organize notes without internet.",
              0,
              { offline: true }
            );
          }
          const organized = await offlineOrganizeNotes(rawText, title);
          const materialId = `offline-mat-${crypto.randomUUID()}`;
          const now = new Date().toISOString();
          const material: Material = {
            id: materialId,
            user_id: userId,
            title: title.trim() || organized.material_title,
            raw_text: rawText.trim(),
            created_at: now,
          };
          const createdTopics: Topic[] = organized.topics.map((t) => ({
            id: `offline-top-${crypto.randomUUID()}`,
            material_id: materialId,
            title: t.title,
            summary: t.summary,
            key_terms: t.key_terms,
            source_excerpt: t.source_excerpt,
            status: 'not_started',
            created_at: now,
          }));
          onCreated(material, createdTopics, selectedFolderId);
          onClose();
          return;
        }

        const res = await api.createTextMaterial(userId, title, rawText);
        onCreated(res.material, res.topics, selectedFolderId);
      } else {
        if (!file) {
          setError('Please pick a photo or PDF of your notes first.');
          setLoading(false);
          return;
        }
        const res = await api.uploadMediaMaterial(userId, title, file);
        onCreated(res.material, res.topics, selectedFolderId);
      }
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Could not organize those notes right now. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#050E24]/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !loading) onClose();
      }}
    >
      <div className="w-full sm:max-w-lg bg-white text-slate-900 rounded-t-[32px] sm:rounded-[28px] shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="px-6 pt-5 pb-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-slate-900">Add Notes</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Fey will organize your notes into quick topics
            </p>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-600 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Segmented Pill Tabs */}
        <div className="px-6 pt-4">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-full bg-[#F1F4F9]">
            <button
              type="button"
              onClick={() => {
                setTab('text');
                setError(null);
              }}
              className={`py-2 px-3 rounded-full text-[13px] font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                tab === 'text' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              Paste Notes
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('media');
                setError(null);
              }}
              className={`py-2 px-3 rounded-full text-[13px] font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                tab === 'media' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5" />
              Photo, PDF or PPT
            </button>
          </div>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto flex-1">
          <div>
            <label htmlFor="material-title" className="block text-xs font-medium text-slate-500 mb-1.5">
              Deck title (optional)
            </label>
            <input
              id="material-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Biology Ch. 4, World History"
              className="w-full rounded-2xl border border-slate-200 bg-[#F8FAFC] px-4 py-3 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#0D2558] focus:bg-white focus:outline-none"
            />
          </div>

          {/* Subject Folder Picker */}
          <div>
            <span className="block text-xs font-medium text-slate-500 mb-1.5">
              Subject folder
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedFolderId(null)}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  selectedFolderId === null
                    ? 'bg-[#0D2558] text-white'
                    : 'bg-[#F1F4F9] text-slate-600 hover:bg-slate-200/80'
                }`}
              >
                None
              </button>

              {folders.map((folder) => {
                const active = selectedFolderId === folder.id;
                const meta = FOLDER_COLOR_META[folder.color] || FOLDER_COLOR_META.blue;
                return (
                  <button
                    key={folder.id}
                    type="button"
                    onClick={() => setSelectedFolderId(folder.id)}
                    className={`rounded-full px-3 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#0D2558] text-white'
                        : 'bg-[#F1F4F9] text-slate-700 hover:bg-slate-200/80'
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${
                        active ? 'ring-1 ring-white/70 ' + meta.dot : meta.dot
                      }`}
                    />
                    {folder.name}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => setCreatingFolder((v) => !v)}
                className="rounded-full bg-[#F1F4F9] hover:bg-slate-200/80 px-3 py-1.5 text-xs font-semibold text-[#0D2558] inline-flex items-center gap-1 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                New
              </button>
            </div>

            {creatingFolder && (
              <div className="mt-2.5 p-3 rounded-2xl bg-[#F8FAFC] border border-slate-200 space-y-2.5">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={newFolderName}
                    onChange={(e) => setNewFolderName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleQuickCreateFolder();
                      }
                    }}
                    placeholder="e.g. Physics, History"
                    autoFocus
                    className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#0D2558] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={!newFolderName.trim()}
                    onClick={handleQuickCreateFolder}
                    className="rounded-full bg-[#0D2558] text-white px-3.5 py-2 text-xs font-semibold disabled:opacity-40 cursor-pointer"
                  >
                    Add
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  {FOLDER_COLOR_OPTIONS.map((c) => {
                    const meta = FOLDER_COLOR_META[c];
                    const selected = newFolderColor === c;
                    return (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setNewFolderColor(c)}
                        aria-label={`Color ${meta.label}`}
                        className={`w-5 h-5 rounded-full ${meta.dot} transition-transform cursor-pointer ${
                          selected ? 'ring-2 ring-offset-2 ring-[#0D2558] scale-110' : 'opacity-70 hover:opacity-100'
                        }`}
                      />
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {tab === 'text' ? (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="material-text" className="text-xs font-medium text-slate-500">
                  Study notes
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setTitle("Newton's Laws of Motion");
                    setRawText(SAMPLE_PHYSICS_NOTES);
                  }}
                  className="text-xs font-semibold text-[#0D2558] hover:underline cursor-pointer"
                >
                  Try sample
                </button>
              </div>
              <textarea
                id="material-text"
                rows={7}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder="Paste your lecture notes, textbook summary, or bullet points..."
                className="w-full rounded-2xl border border-slate-200 bg-[#F8FAFC] p-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0D2558] focus:bg-white focus:outline-none resize-none leading-relaxed"
              />
            </div>
          ) : (
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf,.pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation"
                className="hidden"
                onChange={(e) => {
                  const chosen = e.target.files?.[0] || null;
                  setFile(chosen);
                  setError(null);
                }}
              />

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                onDragEnter={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsDragging(true);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsDragging(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsDragging(false);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsDragging(false);
                  handleDroppedFile(e.dataTransfer?.files?.[0]);
                }}
                className={`w-full rounded-2xl border-2 border-dashed p-8 flex flex-col items-center justify-center text-center transition-all cursor-pointer ${
                  isDragging
                    ? 'border-[#0D2558] bg-sky-100/70 scale-[1.01]'
                    : 'border-slate-300 bg-[#F8FAFC] hover:bg-slate-100/70 hover:border-[#0D2558]'
                }`}
              >
                <div className="w-11 h-11 rounded-full bg-white shadow-xs text-[#0D2558] flex items-center justify-center mb-3">
                  <UploadCloud className="w-5 h-5" />
                </div>
                {isDragging ? (
                  <p className="text-sm font-bold text-[#0D2558]">Drop your file right here!</p>
                ) : file ? (
                  <>
                    <p className="text-sm font-semibold text-slate-900">{file.name}</p>
                    <p className="text-xs text-slate-500 mt-1">
                      {(file.size / 1024 / 1024).toFixed(2)} MB — Tap or drop another to change
                    </p>
                  </>
                ) : (
                  <>
                    <p className="text-sm font-semibold text-slate-900">Drop or choose a photo, PDF, or PowerPoint</p>
                    <p className="text-xs text-slate-500 mt-1">JPG, PNG, WebP, PDF, or .pptx up to 50 MB</p>
                  </>
                )}
              </button>
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading || (tab === 'text' ? rawText.trim().length < 20 : !file)}
            className="w-full btn-pill-ink rounded-full py-3.5 px-5 font-semibold text-[15px] disabled:opacity-50 cursor-pointer"
          >
            {loading ? 'Organizing...' : 'Organize Notes'}
          </button>
        </form>
      </div>
    </div>
  );
};
