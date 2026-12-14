(() => {
  "use strict";

  const repository = "seoultechsigmak/korean-drama-ep01-studio";
  const branch = "main";
  const manifestPath = "episodes.json";
  const publicStudio = "https://seoultechsigmak.github.io/korean-drama-ep01-studio/";
  const contentsApi = "https://api.github.com/repos/" + repository + "/contents/" + manifestPath;
  const storagePrefix = "intl-drama:episode-draft:v1:";
  const maxManifestBytes = 900_000;
  const encoder = new TextEncoder();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const emptyManifest = () => ({ version: 1, episodes: {} });
  const validEpisode = n => typeof n === "string" && /^[1-9]\d{0,2}-[1-9]\d{0,2}$/.test(n);
  const compareEpisodes = (a, b) => a.localeCompare(b, "en", { numeric: true });

  function sourceOf(value) {
    if (!value || !validEpisode(value.number) || typeof value.title !== "string" ||
        typeof value.filename !== "string" || !Array.isArray(value.paragraphs) ||
        !value.paragraphs.length || value.paragraphs.length > 6000) {
      throw new Error("회차 대본 데이터 형식을 확인해 주세요.");
    }
    const paragraphs = value.paragraphs.map(paragraph => {
      if (!paragraph || typeof paragraph.text !== "string") {
        throw new Error("대본 문단을 읽지 못했습니다.");
      }
      const row = { text: paragraph.text };
      if (paragraph.footnote === true) row.footnote = true;
      if (typeof paragraph.noteId === "string") row.noteId = paragraph.noteId;
      if (Number.isInteger(paragraph.anchor) && paragraph.anchor >= 0 &&
          paragraph.anchor < value.paragraphs.length) row.anchor = paragraph.anchor;
      if (Array.isArray(paragraph.highlights)) {
        row.highlights = paragraph.highlights.filter(range =>
          Array.isArray(range) && range.length === 2 && range.every(Number.isInteger) &&
          range[0] >= 0 && range[1] > range[0] && range[1] <= row.text.length);
      }
      return row;
    });
    return { number: value.number, title: value.title.trim().slice(0, 120),
      filename: value.filename.replace(/^.*[\\/]/, "").slice(0, 180), paragraphs };
  }

  function parseManifest(value) {
    if (value?.version !== 1 || !value.episodes || Array.isArray(value.episodes) ||
        typeof value.episodes !== "object") {
      throw new Error("공개 회차 목록을 읽지 못했습니다.");
    }
    const result = emptyManifest();
    for (const [number, entry] of Object.entries(value.episodes)) {
      const source = sourceOf(entry?.source);
      if (String(source.number) !== number || typeof entry.revision !== "string" ||
          !entry.revision) throw new Error("공개 회차 목록에 잘못된 자료가 있습니다.");
      result.episodes[number] = { revision: entry.revision, source };
    }
    return result;
  }

  function base64(bytes) {
    let binary = "";
    for (let offset = 0; offset < bytes.length; offset += 8192) {
      binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
    }
    return btoa(binary);
  }

  function decodeBase64(encoded) {
    return decoder.decode(Uint8Array.from(atob(encoded), ch => ch.charCodeAt(0)));
  }

  function githubError(status) {
    if (status === 401) return "GitHub 토큰을 확인해 주세요.";
    if (status === 403 || status === 404) return "GitHub 저장소의 Contents 읽기·쓰기 권한이 필요합니다.";
    if (status === 422) return "GitHub가 저장 요청을 받지 못했습니다. 저장소의 main 브랜치 권한을 확인해 주세요.";
    if (status === 429) return "GitHub 요청이 많습니다. 잠시 후 다시 시도해 주세요.";
    return "GitHub 공개 저장에 실패했습니다. 잠시 후 다시 시도해 주세요. (" + status + ")";
  }

  function create({ fetcher = (...args) => fetch(...args), storage, canLoadShared = true } = {}) {
    let shared = emptyManifest();

    async function loadShared() {
      if (!canLoadShared) return shared;
      const response = await fetcher("./" + manifestPath, { cache: "no-cache", credentials: "same-origin" });
      if (!response.ok) throw new Error("공개 회차 목록을 불러오지 못했습니다.");
      shared = parseManifest(await response.json());
      return shared;
    }

    function draftNumbers() {
      const numbers = [];
      try {
        for (let i = 0; i < (storage?.length || 0); i++) {
          const key = storage.key(i);
          if (key?.startsWith(storagePrefix)) numbers.push(key.slice(storagePrefix.length));
        }
      } catch {}
      return numbers.filter(validEpisode);
    }

    function readDraft(number) {
      if (!storage) return null;
      try {
        const stored = JSON.parse(storage.getItem(storagePrefix + number));
        if (!stored || stored.source?.number !== number) return null;
        return { source: sourceOf(stored.source), baseRevision: stored.baseRevision || null,
          pendingRevision: stored.pendingRevision || null };
      } catch {
        return null;
      }
    }

    function saveDraft(record) {
      try {
        if (!storage) throw new Error("Storage unavailable");
        storage.setItem(storagePrefix + record.number, JSON.stringify({
          source: sourceOf(record.source), baseRevision: record.baseRevision || null,
          pendingRevision: record.pendingRevision || null
        }));
      } catch {
        throw new Error("이 브라우저에 초안을 저장할 수 없습니다. 저장 공간이나 브라우저 설정을 확인해 주세요.");
      }
    }

    function forgetDraft(number) {
      try { storage?.removeItem(storagePrefix + number); } catch { /* Published copy is already saved. */ }
    }

    async function loadRepository(token) {
      const headers = { Authorization: "Bearer " + token, Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2026-03-10" };
      const response = await fetcher(contentsApi + "?ref=" + branch, { cache: "no-store",
        headers, credentials: "omit", redirect: "error" });
      if (!response.ok) throw new Error(githubError(response.status));
      const file = await response.json();
      if (typeof file.content !== "string" || typeof file.sha !== "string") {
        throw new Error("GitHub에서 공개 회차 목록을 읽지 못했습니다.");
      }
      return { headers, sha: file.sha, manifest: parseManifest(JSON.parse(decodeBase64(file.content))) };
    }

    async function publish(record, token) {
      const source = sourceOf(record.source);
      if (!token || !token.trim()) throw new Error("GitHub 토큰을 입력해 주세요.");
      const revision = globalThis.crypto?.randomUUID?.() || Date.now() + "-" + Math.random().toString(36).slice(2);
      for (let attempt = 0; attempt < 2; attempt++) {
        const { headers, sha, manifest } = await loadRepository(token.trim());
        if ((manifest.episodes[source.number]?.revision || null) !== (record.baseRevision || null)) {
          throw new Error("이 회차의 공개본이 먼저 바뀌었습니다. 페이지를 새로고침하고 새 초안을 만든 뒤 공개해 주세요.");
        }
        manifest.episodes[source.number] = { revision, source };
        const bytes = encoder.encode(JSON.stringify(manifest, null, 2) + "\n");
        if (bytes.length > maxManifestBytes) {
          throw new Error("공개 대본 목록의 저장 한도를 넘었습니다. 문서에 포함된 불필요한 텍스트를 확인해 주세요.");
        }
        const response = await fetcher(contentsApi, {
          method: "PUT", headers: { ...headers, "Content-Type": "application/json" },
          credentials: "omit", redirect: "error",
          body: JSON.stringify({ message: "Update episode " + source.number + " from studio",
            content: base64(bytes), sha, branch })
        });
        if (response.status === 409) continue;
        if (!response.ok) throw new Error(githubError(response.status));
        const result = await response.json();
        shared = manifest;
        try {
          saveDraft({number:source.number, source, baseRevision:record.baseRevision, pendingRevision:revision});
        } catch { /* The public commit succeeded even if browser storage is unavailable. */ }
        return { revision, url: publicStudio + "?episode=" + source.number,
          commitUrl: /^[0-9a-f]{40}$/i.test(result.commit?.sha || "") ?
            "https://github.com/" + repository + "/commit/" + result.commit.sha : null };
      }
      throw new Error("다른 저장이 진행 중입니다. 잠시 후 다시 공개해 주세요.");
    }

    return { loadShared, draftNumbers, readDraft, saveDraft, forgetDraft, publish,
      sharedEpisode: number => shared.episodes[number] || null };
  }

  globalThis.StudioEpisodes = { create, sourceOf, validEpisode, compareEpisodes };
})();
