(() => {
    "use strict";

    const kinds = { image: "이미지", audio: "음성" };
    const roles = { character: "인물", location: "장소", voice: "음색", prop: "소품", start: "시작 이미지" };
    const extensions = { image: /\.(png|jpe?g|webp|avif|gif)$/i, audio: /\.(wav|mp3|m4a|ogg|flac|aac)$/i };
    const template = /* html */ `
        <dialog id="studio-library" aria-labelledby="library-title">
            <div class="library-heading">
                <div>
                    <h2 id="library-title">파일</h2>
                    <p>공통 캐릭터시트와 v3 음성 · 힉스필드 전용 시트는 로컬 제작실에서 확인하세요.</p>
                </div>
                <button type="button" class="library-close" aria-label="파일 닫기">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
                </button>
            </div>
            <div class="library-content">
                <details class="library-mac">
                    <summary>Mac에 제작실 설치</summary>
                    <p>영상을 만들 Mac의 Codex에 아래 글을 붙여 넣으세요. 제작실을 내려받아 설치하고 열어 줍니다. 로그인과 힉스필드 연결은 직접 허용해야 합니다.</p>
                    <p id="library-mac-text">https://seoultechsigmak.github.io/korean-drama-ep01-studio/mac/codex.md 를 읽고 순서대로 이 Mac에 국제교류처 제작실을 설치하고 열어 줘. 프로그램을 설치하기 전에 나에게 물어보고, 영상 생성이나 크레딧 사용은 하지 마.</p>
                    <button type="button" id="library-mac-copy">복사</button> <a href="mac/codex.md" target="_blank" rel="noopener">설치 안내 보기</a>
                </details>
                <div class="library-toolbar">
                    <div class="library-kinds" role="group" aria-label="파일 종류">
                        <button type="button" data-library-kind="all" aria-pressed="true">전체</button>
                        <button type="button" data-library-kind="image" aria-pressed="false">이미지</button>
                        <button type="button" data-library-kind="audio" aria-pressed="false">음성</button>
                    </div>
                    <select id="library-episode" aria-label="참조 파일 회차">
                        <option value="">모든 회차</option>
                    </select>
                    <input id="library-search" type="search" aria-label="파일 검색" placeholder="파일명·인물·장소 검색">
                </div>
                <p id="library-count" class="library-count" aria-live="polite"></p>
                <div id="library-results"></div>
            </div>
        </dialog>`;

    function mediaLocation(value, kind) {
        if (typeof value !== "string" || !/^(?:\.\/)?media\//.test(value)) return null;
        try {
            const root = new URL("media/", location.href);
            const url = new URL(value, location.href);
            const path = decodeURIComponent(url.pathname);
            const rootPath = decodeURIComponent(root.pathname);
            const segments = path.slice(rootPath.length).split("/");
            if (url.origin !== root.origin || !path.startsWith(rootPath) ||
                segments.some((segment) => !segment || segment === "." || segment === ".." || segment.includes("\\")) ||
                !extensions[kind]?.test(path)) return null;
            url.search = "";
            url.hash = "";
            return { url: url.href, path, basename: segments.at(-1) };
        } catch {
            return null;
        }
    }

    function searchable(value) {
        return value.normalize("NFKC").toLocaleLowerCase("ko-KR");
    }

    function catalog(references) {
        const byAsset = new Map();
        for (const reference of references) {
            const { kind, label, filename, episodes, role, character, canonicalId, aliases = [] } = reference;
            const asset = mediaLocation(reference.url, kind);
            if (!asset && !reference.castKey) continue;
            const key = kind + ":" + (reference.castKey || canonicalId || asset.path);
            const file = byAsset.get(key) || {
                kind,
                castKey: reference.castKey,
                url: asset?.url,
                label: label || filename || asset.basename,
                filename: filename || asset.basename,
                roles: new Set(),
                episodes: new Set(),
                aliases: new Set(),
            };
            if (role) file.roles.add(roles[role] || role);
            for (const number of episodes || []) {
                if (globalThis.StudioEpisodes.validEpisode(number)) file.episodes.add(number);
            }
            for (const term of [label, filename, asset?.basename, character, ...aliases]) {
                if (typeof term === "string" && term) file.aliases.add(term);
            }
            byAsset.set(key, file);
        }
        return [...byAsset.values()].map((file) => {
            const episodeList = [...file.episodes].sort(globalThis.StudioEpisodes.compareEpisodes);
            const terms = [file.label, file.filename, kinds[file.kind], ...file.roles, ...file.aliases,
                ...episodeList.map((number) => number + "화")];
            return { ...file, episodes: episodeList, search: searchable(terms.join(" ")) };
        });
    }

    function node(tag, className, text = "") {
        const element = document.createElement(tag);
        if (className) element.className = className;
        if (text) element.textContent = text;
        return element;
    }

    function assetCard(file) {
        if (file.castKey && !file.url && file.role === "character") {
            const url = StudioRefs.still({ category: "character", castKey: file.castKey });
            if (url) file = { ...file, url, filename: file.filename.replace(/\.\w+$/, ".jpg") };
        }
        const article = node("article", "library-card");
        const name = node("h4", "library-filename-label", file.label);
        const caption = node("div", "library-card-caption");
        const details = [
            [...file.roles].join(" · "),
            file.episodes.map((number) => number + "화").join(" · "),
        ].filter(Boolean).join(" / ");
        caption.append(name);
        if (details) caption.append(node("p", "library-meta", details));
        if (file.filename !== file.label) caption.append(node("p", "library-filename", file.filename));
        if (file.castKey && !file.url) {
            caption.append(node("p", "library-meta", "힉스필드 Assets에 보관"));
            if (globalThis.StudioProduction?.castPhoto) {
                const preview=node("button","library-download","캐릭터시트 보기");
                preview.type="button";
                preview.dataset.castPreview=file.castKey;
                caption.append(preview);
            }
            article.append(caption);
            return article;
        }
        const download = node("a", "library-download", "다운로드");
        download.href = file.url;
        download.download = file.filename;
        download.setAttribute("aria-label", file.label + " 다운로드");
        caption.append(download);

        if (file.kind === "image") {
            const preview = node("a", "library-image");
            preview.href = file.url;
            preview.target = "_blank";
            preview.rel = "noopener noreferrer";
            preview.setAttribute("aria-label", file.label + " 원본 이미지 열기 (새 탭)");
            const image = node("img");
            image.alt = file.label;
            image.loading = "lazy";
            image.decoding = "async";
            image.addEventListener("error", () => {
                preview.replaceChildren(node("span", "library-meta", "미리보기를 불러오지 못했습니다."));
            }, { once: true });
            image.src = file.url;
            preview.append(image);
            article.append(preview, caption);
        } else {
            const player = node("audio");
            player.controls = true;
            player.preload = "none";
            player.src = file.url;
            player.setAttribute("aria-label", file.label + " 미리 듣기");
            article.append(caption, player);
        }
        return article;
    }

    function mount({ files, selectedEpisode, beforeOpen }) {
        const opener = document.getElementById("open-library");
        if (!opener || document.getElementById("studio-library")) return;
        document.body.insertAdjacentHTML("beforeend", template);
        const dialog = document.getElementById("studio-library");
        const episodeSelect = document.getElementById("library-episode");
        const input = document.getElementById("library-search");
        const results = document.getElementById("library-results");
        const count = document.getElementById("library-count");
        const kindButtons = Array.from(dialog.querySelectorAll("[data-library-kind]"));
        let assets = [];
        let kind = "all";

        function pausePlayers(except = null) {
            dialog.querySelectorAll("audio").forEach((player) => {
                if (player !== except) player.pause();
            });
        }

        function render() {
            pausePlayers();
            const query = searchable(input.value.trim()).split(/\s+/).filter(Boolean);
            const episode = episodeSelect.value;
            const filtered = assets.filter((asset) =>
                (kind === "all" || asset.kind === kind) &&
                (!episode || asset.episodes.includes(episode)) &&
                query.every((word) => asset.search.includes(word)));
            count.textContent = filtered.length + "개 파일";
            results.replaceChildren();
            if (!filtered.length) {
                results.append(node("p", "library-empty",
                    assets.length ? "검색 조건에 맞는 파일이 없습니다." : "등록된 참조 파일이 없습니다."));
                return;
            }
            for (const [fileKind, label] of Object.entries(kinds)) {
                const matches = filtered.filter((asset) => asset.kind === fileKind);
                if (!matches.length) continue;
                const section = node("section", "library-group");
                const heading = node("h3", "", label);
                const grid = node("div", "library-grid");
                for (const file of matches) grid.append(assetCard(file));
                section.append(heading, grid);
                results.append(section);
            }
        }

        function setKind(next) {
            kind = next;
            for (const button of kindButtons) button.setAttribute("aria-pressed", String(button.dataset.libraryKind === kind));
            render();
        }

        function open() {
            if (dialog.open) return;
            beforeOpen?.();
            assets = catalog(files());
            const episode = selectedEpisode?.();
            const numbers = [...new Set(assets.flatMap((asset) => asset.episodes))].sort(globalThis.StudioEpisodes.compareEpisodes);
            episodeSelect.replaceChildren(new Option("모든 회차", ""), ...numbers.map((number) =>
                new Option(number + "화" + (number === episode ? " · 현재" : ""), String(number))));
            input.value = "";
            setKind("all");
            dialog.showModal();
            dialog.scrollTop = 0;
        }

        opener.setAttribute("aria-haspopup", "dialog");
        opener.addEventListener("click", open);
        dialog.querySelector("#library-mac-copy").addEventListener("click", (event) =>
            window.copy(dialog.querySelector("#library-mac-text").textContent, event.currentTarget));
        dialog.querySelector(".library-close").addEventListener("click", () => {
            pausePlayers();
            dialog.close();
        });
        dialog.addEventListener("cancel", () => pausePlayers());
        dialog.addEventListener("close", () => pausePlayers());
        dialog.addEventListener("play", (event) => {
            if (event.target instanceof HTMLAudioElement) pausePlayers(event.target);
        }, true);
        kindButtons.forEach((button) => button.addEventListener("click", () => setKind(button.dataset.libraryKind)));
        episodeSelect.addEventListener("change", render);
        input.addEventListener("input", render);
        return { open };
    }

    window.StudioLibrary = { mount };
})();
