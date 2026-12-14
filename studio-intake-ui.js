(() => {
    "use strict";

    const firstEpisode = 4;
    const lastEpisode = 15;
    const episodeNumbers = Array.from({ length: lastEpisode }, (_, index) => index + 1);
    const supportedFile = /\.(hwp|hwpx|txt|md|markdown)$/i;

    const template = /* html */ `
        <dialog class="studio-intake" id="studio-intake" data-studio-intake aria-labelledby="intake-title">
            <div class="intake-heading">
                <div>
                    <h2 id="intake-title">대본 등록</h2>
                    <p>대본을 읽어 씬, 콘티, 컷 타이밍, 프롬프트 초안을 만듭니다.</p>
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
                                <select id="intake-episode" aria-describedby="intake-episode-note" required></select>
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
                            <button class="intake-button intake-primary" id="intake-prepare" type="submit">제작실 초안 만들기</button>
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
                    <p class="intake-hint">1–3화는 기존 제작실을 사용합니다.</p>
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

        const getEpisodes = () => new Map(episodes().map((entry) => [Number(entry.number), entry]));
        const isPublished = (entry) => entry?.published ?? Boolean(entry?.ready && !entry?.draft);
        function makeNode(tag, contents) {
            const node = document.createElement(tag);
            node.textContent = contents;
            return node;
        }

        for (const number of episodeNumbers.slice(firstEpisode - 1)) {
            const option = makeNode("option", number + "화");
            option.value = String(number);
            episode.append(option);
        }

        function renderOverview() {
            const snapshot = getEpisodes();
            const grid = element("intake-episodes");
            const focused = document.activeElement?.dataset.intakeEpisode;
            grid.replaceChildren();
            for (const number of episodeNumbers) {
                const entry = snapshot.get(number);
                const published = isPublished(entry);
                const label = number < firstEpisode ? "기존 제작실" : entry?.publishing ? "배포 대기"
                    : published && entry.draft ? "공개·로컬" : published ? "공개"
                    : entry?.draft ? "로컬 저장" : entry?.preview ? "미리보기" : "미등록";
                const cell = document.createElement("li");
                const tile = document.createElement(number < firstEpisode ? "div" : "button");
                tile.className = "intake-episode-tile";
                tile.append(makeNode("span", String(number).padStart(2, "0")), makeNode("small", label));
                tile.title = [number + "화", entry?.title, label].filter(Boolean).join(" · ");
                if (number >= firstEpisode) {
                    tile.type = "button";
                    tile.disabled = Boolean(busy);
                    tile.dataset.intakeEpisode = String(number);
                    tile.setAttribute("aria-label", tile.title);
                    tile.setAttribute("aria-pressed", String(Number(episode.value) === number));
                    tile.addEventListener("click", () => {
                        if (Number(episode.value) === number) return;
                        episode.value = String(number);
                        changeEpisode();
                    });
                }
                cell.append(tile);
                grid.append(cell);
            }
            if (focused && !busy) grid.querySelector('[data-intake-episode="' + focused + '"]')?.focus();
            const selected = snapshot.get(Number(episode.value));
            const selectedLabel = selected?.publishing ? "공개 배포 대기 중"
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
            prepareButton.disabled = disabled || !hasInput;
            prepareButton.textContent = busy === "prepare" ? "제작실 초안 만드는 중…" : "제작실 초안 만들기";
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
            const saved = existingDraft?.(Number(episode.value));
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
                await callback();
            } catch (failure) {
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
            if (dialog.open) return;
            const current = Number(selectedEpisode?.());
            if (Number.isInteger(target) && target >= firstEpisode && target <= lastEpisode) {
                if (Number(episode.value) !== target && !busy) {
                    episode.value = String(target);
                    clearResult();
                }
            } else if (!record && !busy && current >= firstEpisode && current <= lastEpisode) {
                episode.value = String(current);
            } else if (!dialog.dataset.opened) {
                const snapshot = getEpisodes();
                const number = episodeNumbers.slice(firstEpisode - 1).find((candidate) => {
                    const entry = snapshot.get(candidate);
                    return !entry?.ready && !entry?.draft && !isPublished(entry);
                });
                episode.value = String(number || firstEpisode);
            }
            dialog.dataset.opened = "true";
            restoreDraft();
            renderOverview();
            renderControls();
            dialog.showModal();
        }

        opener.setAttribute("aria-haspopup", "dialog");
        opener.addEventListener("click", () => open());
        dialog.querySelector("[data-close-intake]").addEventListener("click", () => dialog.close());
        dialog.addEventListener("close", () => setPublishOpen(false));
        episode.addEventListener("change", changeEpisode);
        name.addEventListener("input", () => { clearResult(); renderControls(); });
        text.addEventListener("input", () => { clearResult(); renderControls(); });
        file.addEventListener("change", () => selectFile(file.files[0]));
        element("intake-clear-file").addEventListener("click", () => selectFile(null));
        for (const input of modeInputs) {
            input.addEventListener("change", () => {
                sourceMode = input.value;
                element("intake-file-pane").hidden = sourceMode !== "file";
                element("intake-text-pane").hidden = sourceMode !== "text";
                clearResult();
                renderControls();
            });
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
            const number = Number(episode.value);
            if (number < firstEpisode || number > lastEpisode || prepareButton.disabled) return;
            const input = sourceMode === "file" ? selectedFile : text.value;
            clearResult();
            await run("prepare", async () => {
                const prepared = await prepare(input, number, name.value.trim());
                showResult(prepared);
                record = prepared;
                status.textContent = number + "화 제작실 초안이 준비됐습니다.";
                if (dialog.open) element("intake-result-heading").focus();
            });
        });
        previewButton.addEventListener("click", async () => {
            if (!record || busy) return;
            await run("preview", async () => {
                await preview(record);
                if (dialog.open) dialog.close();
            });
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
        return { open };
    }

    window.StudioIntake = { mount };
})();
