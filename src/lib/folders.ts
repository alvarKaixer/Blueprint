import type { FolderColor, FolderState, Material, SubjectFolder, Topic } from '../types';

const STORAGE_PREFIX = 'blueprint_folders_v1_';

export const FOLDER_COLOR_OPTIONS: FolderColor[] = [
  'blue',
  'yellow',
  'emerald',
  'rose',
  'violet',
  'cyan',
];

export const FOLDER_COLOR_META: Record<
  FolderColor,
  {
    label: string;
    dot: string;
    iconBg: string;
    bar: string;
    pillBg: string;
    pillText: string;
  }
> = {
  blue: {
    label: 'Blueprint',
    dot: 'bg-[#2563EB]',
    iconBg: 'bg-blue-50 text-[#2563EB]',
    bar: 'bg-[#2563EB]',
    pillBg: 'bg-blue-50',
    pillText: 'text-[#1D4ED8]',
  },
  yellow: {
    label: 'Highlight',
    dot: 'bg-[#EAB308]',
    iconBg: 'bg-amber-50 text-amber-600',
    bar: 'bg-[#EAB308]',
    pillBg: 'bg-amber-50',
    pillText: 'text-amber-700',
  },
  emerald: {
    label: 'Mint',
    dot: 'bg-[#10B981]',
    iconBg: 'bg-emerald-50 text-emerald-600',
    bar: 'bg-[#10B981]',
    pillBg: 'bg-emerald-50',
    pillText: 'text-emerald-700',
  },
  rose: {
    label: 'Coral',
    dot: 'bg-[#F43F5E]',
    iconBg: 'bg-rose-50 text-rose-600',
    bar: 'bg-[#F43F5E]',
    pillBg: 'bg-rose-50',
    pillText: 'text-rose-700',
  },
  violet: {
    label: 'Plum',
    dot: 'bg-[#7C3AED]',
    iconBg: 'bg-violet-50 text-violet-600',
    bar: 'bg-[#7C3AED]',
    pillBg: 'bg-violet-50',
    pillText: 'text-violet-700',
  },
  cyan: {
    label: 'Sky',
    dot: 'bg-[#0EA5E9]',
    iconBg: 'bg-sky-50 text-sky-600',
    bar: 'bg-[#0EA5E9]',
    pillBg: 'bg-sky-50',
    pillText: 'text-sky-700',
  },
};

const EMPTY_STATE: FolderState = {
  folders: [],
  topicFolders: {},
  seeded: false,
};

function storageKey(userId: string): string {
  return `${STORAGE_PREFIX}${userId}`;
}

export function loadFolderState(userId: string): FolderState {
  if (typeof window === 'undefined' || !userId) return { ...EMPTY_STATE };
  try {
    const raw = localStorage.getItem(storageKey(userId));
    if (!raw) return { ...EMPTY_STATE };
    const parsed = JSON.parse(raw) as Partial<FolderState>;
    const folders = Array.isArray(parsed.folders)
      ? parsed.folders.filter(
          (f): f is SubjectFolder =>
            Boolean(f && typeof f.id === 'string' && typeof f.name === 'string')
        )
      : [];
    const topicFolders =
      parsed.topicFolders && typeof parsed.topicFolders === 'object'
        ? { ...parsed.topicFolders }
        : {};
    return {
      folders,
      topicFolders,
      seeded: Boolean(parsed.seeded),
    };
  } catch {
    return { ...EMPTY_STATE };
  }
}

export function saveFolderState(userId: string, state: FolderState): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

export function ensureStarterFolder(
  state: FolderState,
  topics: Topic[],
  materials: Material[]
): { state: FolderState; changed: boolean } {
  if (state.seeded || state.folders.length > 0 || topics.length === 0) {
    return { state, changed: false };
  }

  const bioRegex = /biology|photosynthesis|mitosis|cell/i;
  const bioTopics = topics.filter(
    (t) => bioRegex.test(t.title) || bioRegex.test(t.summary)
  );
  const bioMaterials = materials.filter((m) => bioRegex.test(m.title));

  let starterName = 'General';
  let starterTopics: Topic[] = [];

  if (bioTopics.length > 0 || bioMaterials.length > 0) {
    starterName = 'Biology';
    const bioMaterialIds = new Set(bioMaterials.map((m) => m.id));
    starterTopics = topics.filter(
      (t) =>
        bioRegex.test(t.title) ||
        bioRegex.test(t.summary) ||
        bioMaterialIds.has(t.material_id)
    );
  } else if (materials.length === 1) {
    starterName = materials[0].title.trim() || 'General';
    starterTopics = topics;
  } else if (materials.length > 1) {
    starterName = materials[0].title.trim() || 'General';
    starterTopics = topics.filter((t) => t.material_id === materials[0].id);
  } else {
    starterTopics = topics;
  }

  const folder: SubjectFolder = {
    id: `folder-${crypto.randomUUID()}`,
    name: starterName,
    color: 'blue',
    created_at: new Date().toISOString(),
  };

  const nextTopicFolders = { ...state.topicFolders };
  for (const t of starterTopics) {
    nextTopicFolders[t.id] = folder.id;
  }

  return {
    state: {
      folders: [folder],
      topicFolders: nextTopicFolders,
      seeded: true,
    },
    changed: true,
  };
}

export function createFolder(
  state: FolderState,
  name: string,
  color: FolderColor = 'blue'
): { state: FolderState; folder: SubjectFolder } {
  const cleanName = name.trim() || 'New Subject';
  const folder: SubjectFolder = {
    id: `folder-${crypto.randomUUID()}`,
    name: cleanName,
    color,
    created_at: new Date().toISOString(),
  };
  return {
    folder,
    state: {
      ...state,
      seeded: true,
      folders: [...state.folders, folder],
    },
  };
}

export function renameFolder(
  state: FolderState,
  folderId: string,
  name: string,
  color?: FolderColor
): FolderState {
  const cleanName = name.trim();
  if (!cleanName) return state;
  return {
    ...state,
    folders: state.folders.map((f) =>
      f.id === folderId
        ? { ...f, name: cleanName, color: color ?? f.color }
        : f
    ),
  };
}

export function deleteFolder(state: FolderState, folderId: string): FolderState {
  const nextTopicFolders: Record<string, string> = {};
  for (const [topicId, fId] of Object.entries(state.topicFolders)) {
    if (fId !== folderId) {
      nextTopicFolders[topicId] = fId;
    }
  }
  return {
    ...state,
    folders: state.folders.filter((f) => f.id !== folderId),
    topicFolders: nextTopicFolders,
  };
}

export function assignTopicToFolder(
  state: FolderState,
  topicId: string,
  folderId: string | null
): FolderState {
  const nextTopicFolders = { ...state.topicFolders };
  if (folderId) {
    nextTopicFolders[topicId] = folderId;
  } else {
    delete nextTopicFolders[topicId];
  }
  return {
    ...state,
    topicFolders: nextTopicFolders,
  };
}

export function assignTopicsToFolder(
  state: FolderState,
  topicIds: string[],
  folderId: string | null
): FolderState {
  const nextTopicFolders = { ...state.topicFolders };
  for (const topicId of topicIds) {
    if (folderId) {
      nextTopicFolders[topicId] = folderId;
    } else {
      delete nextTopicFolders[topicId];
    }
  }
  return {
    ...state,
    topicFolders: nextTopicFolders,
  };
}

export function pruneDeletedTopics(
  state: FolderState,
  removedTopicIds: Set<string>
): FolderState {
  if (removedTopicIds.size === 0) return state;
  const nextTopicFolders: Record<string, string> = {};
  let changed = false;
  for (const [topicId, fId] of Object.entries(state.topicFolders)) {
    if (removedTopicIds.has(topicId)) {
      changed = true;
    } else {
      nextTopicFolders[topicId] = fId;
    }
  }
  if (!changed) return state;
  return {
    ...state,
    topicFolders: nextTopicFolders,
  };
}
