(() => {
    "use strict";

    const validEpisode = globalThis.StudioEpisodes.validEpisode;
    const supportedFile = /\.(hwp|hwpx|txt|md|markdown)$/i;

    const template = /* html */ `
        <dialog class="studio-intake" id="studio-intake" data-studio-intake aria-labelledby="intake-title">
            <div class="intake-heading">
                <div>
                    <h2 id="intake-title">대본 등록</h2>
                    <p>대본 하나로 콘티와 프리비즈, Muse Video 2.0 최대 30초 프롬프트를 만듭니다. 구도와 프롬프트를 확인한 뒤 승인한 묶음만 힉스필드에서 생성합니다.</p>
                </div>
                <button class="intake-close" type="button" data-close-intake aria-label="대본 등록 닫기">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
                </button>
            </div>
            <div class="intake-grid">
                <div class="intake-editor">
                    <form id="intake-form">
                        <div class="intake-fields">
                            <label for="intake-episode">회차
                                <input type="text" id="intake-episode" placeholder="예: 3-1" maxlength="7" pattern="[1-9][0-9]{0,2}-[1-9][0-9]{0,2}" title="과-회차 형식으로 입력하세요. 예: 3-1" aria-describedby="intake-episode-note" required>
                            </label>
                            <label for="intake-name">회차 제목 <span>선택</span>
                                <input id="intake-name" type="text" maxlength="120" placeholder="비워 두면 대본에서 가져옵니다">
                            </label>
                        </div>
                        <p class="intake-hint" id="intake-episode-note"></p>

                        <fieldset class="intake-source">
                            <legend>대본 입력</legend>
                            <div class="intake-source-switch">
                                <label><input type="radio" name="intake-source" value="file" checked> 파일 업로드</label>
                                <label><input type="radio" name="intake-source" value="text"> 텍스트 붙여넣기</label>
                            </div>
                        </fieldset>
                        <div id="intake-file-pane">
                            <label class="intake-drop" for="intake-file">
                                <input id="intake-file" class="intake-visually-hidden" type="file" accept=".hwp,.hwpx,.txt,.md,.markdown">
                                <span class="intake-drop-title">파일을 놓거나 선택하세요</span>
                                <span class="intake-hint">HWP · HWPX · TXT · MD</span>
                            </label>
                            <div class="intake-file-selection" id="intake-file-selection" hidden>
                                <span id="intake-filename"></span>
                                <button type="button" id="intake-clear-file" class="intake-text-button">파일 지우기</button>
                            </div>
                        </div>
                        <div id="intake-text-pane" hidden>
                            <label class="intake-visually-hidden" for="intake-text">대본 텍스트</label>
                            <textarea id="intake-text" rows="7" placeholder="대본의 제목, 씬 표기, 지문, 대사를 붙여넣으세요."></textarea>
                        </div>
                        <div class="intake-actions">
                            <button class="intake-button intake-primary" id="intake-prepare" type="submit">프리비즈·프롬프트 만들기</button>
                        </div>
                    </form>
                    <p class="intake-message" id="intake-status" role="status"></p>
                    <p class="intake-message intake-error" id="intake-error" role="alert" tabindex="-1"></p>

                    <section class="intake-result" id="intake-result" aria-labelledby="intake-result-heading" hidden>
                        <h3 id="intake-result-heading" tabindex="-1"></h3>
                        <dl class="intake-metrics" id="intake-metrics"></dl>
                        <details class="intake-scenes">
                            <summary>씬 목록</summary>
                            <ol id="intake-scenes"></ol>
                        </details>
                        <ul class="intake-review" id="intake-review" hidden></ul>
                        <div class="intake-actions">
                            <button class="intake-button" id="intake-preview" type="button">제작실에서 미리보기</button>
                            <button class="intake-button" id="intake-save" type="button">이 브라우저에 저장</button>
                            <button class="intake-button" id="intake-open-publish" type="button" aria-expanded="false" aria-controls="intake-publish-form">공개 배포</button>
                        </div>
                        <form class="intake-publish" id="intake-publish-form" hidden>
                            <p>등록한 회차의 대본과 초안이 공개 제작실에 표시됩니다. 배포가 완료되기까지 시간이 걸릴 수 있습니다.</p>
                            <label for="intake-token">GitHub 액세스 토큰</label>
                            <input id="intake-token" type="password" autocomplete="off" spellcheck="false" required>
                            <p class="intake-hint">
                                <a href="https://github.com/settings/personal-access-tokens/new?name=Drama%20Studio&amp;contents=write" target="_blank" rel="noopener noreferrer">토큰 만들기</a>
                                · <strong>seoultechsigmak/korean-drama-ep01-studio</strong> 저장소에 <strong>Contents: Read and write</strong> 권한을 선택하세요.
                            </p>
                            <label class="intake-confirm" id="intake-replace" for="intake-confirm-replace" hidden>
                                <input id="intake-confirm-replace" type="checkbox">
                                현재 공개된 회차를 이 초안으로 교체합니다.
                            </label>
                            <button class="intake-button intake-primary" id="intake-publish" type="submit">공개 제작실에 배포 요청</button>
                        </form>
                        <p id="intake-publication" class="intake-publication" hidden></p>
                    </section>
                </div>
                <section class="intake-overview" aria-labelledby="intake-overview-title">
                    <h3 id="intake-overview-title">회차 현황</h3>
                    <ol id="intake-episodes"></ol>
                    <p class="intake-hint">새 회차는 과-회차 형식으로 입력하세요. 등록된 회차를 누르면 그 회차를 수정할 수 있습니다.</p>
                </section>
            </div>
        </dialog>`;

    function mount({ episodes, prepare, preview, save, publish, publishSupported, selectedEpisode, existingDraft }) {
        const opener = document.getElementById("open-intake");
        if (!opener || document.getElementById("studio-intake")) return;
        document.body.insertAdjacentHTML("beforeend", template);
        const element = (id) => document.getElementById(id);
        const dialog = element("studio-intake");
        const episode = element("intake-episode");
        const name = element("intake-name");
        const file = element("intake-file");
        const text = element("intake-text");
        const prepareButton = element("intake-prepare");
        const previewButton = element("intake-preview");
        const saveButton = element("intake-save");
        const publishToggle = element("intake-open-publish");
        const publishForm = element("intake-publish-form");
        const token = element("intake-token");
        const confirmation = element("intake-confirm-replace");
        const publishButton = element("intake-publish");
        const publicResult = element("intake-publication");
        const status = element("intake-status");
        const error = element("intake-error");
        const result = element("intake-result");
        const modeInputs = Array.from(dialog.querySelectorAll('input[name="intake-source"]'));
        const drop = dialog.querySelector(".intake-drop");
        let sourceMode = "file";
        let selectedFile = null;
        let record = null;
        let localSaved = false;
        let publicSaved = false;
        let busy = "";

        const getEpisodes = () => new Map(episodes().map((entry) => [entry.number, entry]));
        const isPublished = (entry) => entry?.published ?? Boolean(entry?.ready && !entry?.draft);
        function hasEpisode(number) {
            const entry = getEpisodes().get(number);
            return Boolean(entry?.ready || entry?.draft || entry?.preview || entry?.publishing ||
                isPublished(entry) || existingDraft?.(number));
        }
        function requireNewEpisode(number) {
            if (record?.number === number || hasEpisode(number)) {
                throw new Error(number + "화에 기존 자료가 있습니다. 새 회차 번호로 가져오세요.");
            }
        }
        function makeNode(tag, contents) {
            const node = document.createElement(tag);
            node.textContent = contents;
            return node;
        }

        function renderOverview() {
            const snapshot = getEpisodes();
            const grid = element("intake-episodes");
            const focused = document.activeElement?.dataset.intakeEpisode;
            grid.replaceChildren();
            for (const number of snapshot.keys()) {
                const entry = snapshot.get(number);
                const published = isPublished(entry);
                const label = entry?.publishing ? "배포 대기"
                    : published && entry.draft ? "공개·로컬" : published ? "공개"
                    : entry?.draft ? "로컬 저장" : entry?.preview ? "미리보기" : "미등록";
                const cell = document.createElement("li");
                const tile = document.createElement("button");
                tile.className = "intake-episode-tile";
                tile.append(makeNode("span", number + "화"), makeNode("small", label));
                tile.title = [number + "화", entry?.title, label].filter(Boolean).join(" · ");
                {
                    tile.type = "button";
                    tile.disabled = Boolean(busy);
                    tile.dataset.intakeEpisode = String(number);
                    tile.setAttribute("aria-label", tile.title);
                    tile.setAttribute("aria-pressed", String(episode.value === number));
                    tile.addEventListener("click", () => {
                        if (episode.value === number) return;
                        episode.value = String(number);
                        changeEpisode();
                    });
                }
                cell.append(tile);
                grid.append(cell);
            }
            if (focused && !busy) grid.querySelector('[data-intake-episode="' + focused + '"]')?.focus();
            const selected = snapshot.get(episode.value);
            const selectedLabel = !validEpisode(episode.value) ? "과와 회차를 숫자로 입력하세요. 예: 3-1"
                : !selected ? "새 회차 · " + episode.value + "화" : selected?.publishing ? "공개 배포 대기 중"
                : isPublished(selected) ? "공개 제작실에 등록된 회차"
                : selected?.draft ? "이 브라우저에 저장된 회차" : "";
            element("intake-episode-note").textContent = selectedLabel
                ? [selectedLabel, selected?.title].filter(Boolean).join(" · ")
                : "";
            const replace = Boolean(isPublished(selected));
            element("intake-replace").hidden = !replace;
            confirmation.required = replace;
        }

        function setPublishOpen(open) {
            publishForm.hidden = !open;
            publishToggle.setAttribute("aria-expanded", String(open));
            if (!open) {
                token.value = "";
                confirmation.checked = false;
            }
        }

        function renderControls() {
            const disabled = Boolean(busy);
            for (const input of [episode, name, file, text, ...modeInputs]) input.disabled = disabled;
            element("intake-clear-file").disabled = disabled;
            const hasInput = sourceMode === "file" ? Boolean(selectedFile) : Boolean(text.value.trim());
            prepareButton.disabled = disabled || !hasInput || !validEpisode(episode.value);
            prepareButton.textContent = busy === "prepare" || busy === "import"
                ? "프리비즈·프롬프트 만드는 중…" : "프리비즈·프롬프트 만들기";
            previewButton.disabled = disabled || !record;
            saveButton.disabled = disabled || !record || localSaved || publicSaved;
            saveButton.textContent = busy === "save" ? "로컬 저장 중…" : localSaved ? "이 브라우저에 저장됨" : "이 브라우저에 저장";
            publishToggle.hidden = !publishSupported;
            publishToggle.disabled = disabled || !record || publicSaved;
            publishButton.disabled = disabled;
            token.disabled = disabled;
            confirmation.disabled = disabled;
            publishButton.textContent = busy === "publish" ? "배포 요청 중…" : "공개 제작실에 배포 요청";
        }

        function clearResult() {
            record = null;
            localSaved = false;
            publicSaved = false;
            result.hidden = true;
            publicResult.hidden = true;
            setPublishOpen(false);
            status.textContent = "";
            error.textContent = "";
        }

        function changeEpisode() {
            clearResult();
            restoreDraft();
            renderOverview();
            renderControls();
        }

        function selectFile(nextFile) {
            selectedFile = nextFile && supportedFile.test(nextFile.name) ? nextFile : null;
            clearResult();
            if (!selectedFile) file.value = "";
            if (nextFile && !selectedFile) error.textContent = "HWP, HWPX, TXT, MD 파일을 선택하세요.";
            element("intake-file-selection").hidden = !selectedFile;
            element("intake-filename").textContent = selectedFile?.name || "";
            renderControls();
        }

        function showResult(prepared) {
            const { script, items, team_prompt_groups: groups, previs_plan: previs } = prepared.data;
            element("intake-result-heading").textContent = [prepared.number + "화", prepared.title].filter(Boolean).join(" · ");
            const metrics = element("intake-metrics");
            metrics.replaceChildren();
            for (const [label, value] of [
                ["씬", script.scenes.length],
                ["콘티 컷", items.filter((item) => item.leaf).length],
                ...(previs ? [["프리비즈 컷", previs.cuts.length]] : []),
                ["프롬프트 묶음", groups.length],
            ]) {
                const item = document.createElement("div");
                item.append(makeNode("dt", label), makeNode("dd", value));
                metrics.append(item);
            }
            element("intake-scenes").replaceChildren(...script.scenes.map((scene) => makeNode("li", scene.title)));
            previewButton.textContent = previs ? "블록 프리비즈 미리보기" : "제작실에서 미리보기";
            const warnings = element("intake-review");
            warnings.replaceChildren(...(prepared.warnings || []).map((note) => makeNode("li", note)));
            warnings.hidden = !warnings.childElementCount;
            result.hidden = false;
        }

        function restoreDraft() {
            if (record) return;
            const saved = existingDraft?.(episode.value);
            if (!saved) return;
            showResult(saved);
            record = saved;
            localSaved = true;
        }

        async function run(action, callback, redacted = "") {
            if (busy) return;
            busy = action;
            error.textContent = "";
            status.textContent = "";
            renderControls();
            renderOverview();
            try {
                return await callback();
            } catch (failure) {
                // The automatic caller surfaces the error outside the closed dialog.
                if (action === "import") throw failure;
                const message = failure?.message || "작업을 완료하지 못했습니다.";
                error.textContent = redacted ? String(message).replaceAll(redacted, "••••") : message;
                if (dialog.open) error.focus();
            } finally {
                busy = "";
                renderControls();
                renderOverview();
            }
        }

        function showPublication(response) {
            const validLink = (url) => typeof url === "string" && /^https:\/\//i.test(url);
            publicResult.textContent = "배포를 요청했습니다. 공개 제작실에 반영되기까지 시간이 걸릴 수 있습니다.";
            for (const [label, url] of [["공개 제작실 열기", response?.url], ["GitHub 변경 내역", response?.commitUrl]]) {
                if (!validLink(url)) continue;
                const link = makeNode("a", label);
                link.href = url;
                link.target = "_blank";
                link.rel = "noopener noreferrer";
                publicResult.append(" ", link);
            }
            publicResult.hidden = false;
        }

        function open(target) {
            if (dialog.open || busy === "import") return;
            if (!busy && (validEpisode(target) || !dialog.dataset.opened)) {
                if (validEpisode(target)) episode.value = target;
                else {
                    const [lesson, part] = [...getEpisodes().keys()].at(-1).split("-").map(Number);
                    episode.value = lesson + "-" + (part + 1);
                }
                clearResult();
            }
            dialog.dataset.opened = "true";
            restoreDraft();
            renderOverview();
            renderControls();
            dialog.showModal();
        }

        function setMode(mode) {
            sourceMode = mode;
            for (const input of modeInputs) input.checked = input.value === mode;
            element("intake-file-pane").hidden = mode !== "file";
            element("intake-text-pane").hidden = mode !== "text";
            clearResult();
            renderControls();
        }

        async function openPreview(prepared) {
            await preview(prepared);
            if (dialog.open) dialog.close();
        }

        async function prepareDraft(input, number, title, automatic) {
            const prepared = await prepare(input, number, title);
            // prepare() waits for the shared episode list. Check again after that wait.
            const autoPreview = automatic || (dialog.open && !hasEpisode(number));
            if (automatic) {
                requireNewEpisode(number);
                episode.value = number;
                name.value = "";
                file.value = "";
                setMode("file");
                selectFile(input);
                dialog.dataset.opened = "true";
            }
            showResult(prepared);
            record = prepared;
            status.textContent = number + "화 프리비즈와 프롬프트가 준비됐습니다.";
            if (autoPreview) await openPreview(prepared);
            else if (dialog.open) element("intake-result-heading").focus();
            return prepared;
        }

        async function importDraft(number, inputFile) {
            if (!validEpisode(number)) throw new Error("회차를 3-1 형식으로 입력하세요.");
            if (!supportedFile.test(inputFile?.name) || typeof inputFile?.arrayBuffer !== "function") {
                throw new Error("HWP, HWPX, TXT 또는 Markdown 대본 파일을 선택하세요.");
            }
            if (busy || dialog.open) throw new Error("대본 등록이 진행 중입니다. 등록을 마치고 다시 시도하세요.");
            requireNewEpisode(number);
            if (record && !localSaved && !publicSaved && !getEpisodes().get(record.number)?.preview) {
                throw new Error(record.number + "화에 검토 중인 초안이 있습니다. 대본 등록 창에서 먼저 확인해 주세요.");
            }
            if (!record && (selectedFile || text.value.trim() || name.value.trim())) {
                throw new Error("대본 등록 창에 작성 중인 내용이 있습니다. 먼저 초안을 만들거나 입력을 비워 주세요.");
            }
            return run("import", () => prepareDraft(inputFile, number, "", true));
        }

        opener.setAttribute("aria-haspopup", "dialog");
        opener.addEventListener("click", () => open());
        dialog.querySelector("[data-close-intake]").addEventListener("click", () => dialog.close());
        dialog.addEventListener("close", () => setPublishOpen(false));
        episode.addEventListener("input", changeEpisode);
        name.addEventListener("input", () => { clearResult(); renderControls(); });
        text.addEventListener("input", () => { clearResult(); renderControls(); });
        file.addEventListener("change", () => selectFile(file.files[0]));
        element("intake-clear-file").addEventListener("click", () => selectFile(null));
        for (const input of modeInputs) {
            input.addEventListener("change", () => setMode(input.value));
        }
        for (const event of ["dragenter", "dragover"]) {
            drop.addEventListener(event, (e) => {
                e.preventDefault();
                if (!busy) drop.classList.add("intake-dragging");
            });
        }
        drop.addEventListener("dragleave", (e) => {
            if (!drop.contains(e.relatedTarget)) drop.classList.remove("intake-dragging");
        });
        drop.addEventListener("drop", (e) => {
            e.preventDefault();
            drop.classList.remove("intake-dragging");
            if (!busy && e.dataTransfer.files.length) selectFile(e.dataTransfer.files[0]);
        });

        element("intake-form").addEventListener("submit", async (e) => {
            e.preventDefault();
            const number = episode.value;
            if (!validEpisode(number) || prepareButton.disabled) return;
            const input = sourceMode === "file" ? selectedFile : text.value;
            clearResult();
            await run("prepare", () => prepareDraft(input, number, name.value.trim(), false));
        });
        previewButton.addEventListener("click", async () => {
            if (!record || busy) return;
            await run("preview", () => openPreview(record));
        });
        saveButton.addEventListener("click", async () => {
            if (!record || busy) return;
            await run("save", async () => {
                await save(record);
                localSaved = true;
                status.textContent = record.number + "화 초안을 이 브라우저에 저장했습니다.";
            });
        });
        publishToggle.addEventListener("click", () => {
            if (!record || busy) return;
            setPublishOpen(publishForm.hidden);
            if (!publishForm.hidden) token.focus();
        });
        publishForm.addEventListener("submit", async (e) => {
            e.preventDefault();
            const accessToken = token.value.trim();
            token.value = "";
            if (!record || busy || !publishSupported) return;
            if (isPublished(getEpisodes().get(record.number)) && !confirmation.checked) {
                renderOverview();
                error.textContent = "현재 공개된 회차를 교체하려면 확인란을 선택하세요.";
                confirmation.focus();
                return;
            }
            if (!accessToken) {
                error.textContent = "GitHub 액세스 토큰을 입력하세요.";
                token.focus();
                return;
            }
            await run("publish", async () => {
                const response = await publish(record, accessToken);
                publicSaved = true;
                showPublication(response);
                setPublishOpen(false);
            }, accessToken);
        });

        renderControls();
        return { open, importDraft };
    }

    window.StudioIntake = { mount };
})();
