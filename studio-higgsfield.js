(() => {
  "use strict";

  const skillRequest = "힉스필드 스킬($higgsfield)을 사용해 Happy Wan용 프롬프트를 작성해줘. 영상 생성 없이 프롬프트만 작성해줘.";

  const rules = [
    "Higgsfield Happy Wan용 단독 프롬프트 하나를 코드 블록에 작성한다. 16:9, 720p, 오디오 켬. 제시된 생성 길이를 지키고 짧은 씬을 45초까지 늘리지 않는다.",
    "연출 지시는 영어로 쓰고, 아래 한국어 음향·마지막 컷·발화 속도 지시는 원문 그대로 본문 끝에 한 번 넣는다. 발화는 원문의 언어, 화자, 조사, 어미, 문장부호와 필수 표현대로 인용한다. 원문 지문은 영상에서 관찰 가능한 행동으로 옮긴다.",
    "SCENE CONTEXT → ACTIVE REFERENCES → 공간과 FIRST FRAME / BLOCKING → FORMAT MODE와 필요한 카메라·연기 지시 → 타임라인과 AUDIO → POSITIVE LOCKS 순으로 쓴다.",
    "실제로 첨부하는 참조만 ACTIVE REFERENCES에 쓴다. 첫 컷에서 쓰는 장소나 스타트 이미지의 역할은 자료의 설명을 따른다. 매체별 실제 첨부 순서로 @IMAGE1, @VIDEO1, @AUDIO1 같은 태그를 정하고, 외형·배치·음색·연속성 중 각 참조가 정하는 범위를 한 줄로 제한한다.",
    "이어 생성은 같은 씬의 직전 실제 생성 영상이 첨부된 경우에만 그 마지막 배치·손·시선·소품 상태를 잇는다. 기존 영상은 연속성 참조로만 사용한다. 유료 영상 편집과 수정 목적의 재생성은 금지한다.",
    "씬 끝까지 먼저 읽는다. ACTING TASK는 필요할 때 타임라인 앞에 두고, 각 인물의 목표와 방해를 상대나 소품을 향한 관찰 가능한 행동으로 풀어 쓴다. 말 없는 청자 역시 무엇을 확인하고 언제 시선을 옮기는지 원문에서 근거를 찾는다.",
    "생성 묶음은 지정된 길이 내에서 0.0초부터 빈틈 없이 쓴다. 시간이 먼저 오는 컷 제목, 내부 HARD CUT 시점, 각 구간의 END STATE를 명시한다. 유지 구간은 같은 카메라에서 동작과 대사만 이어가며 화자 교대만으로 자르지 않는다. 원문과 승인된 콘티에 근거가 있는 경우 카메라 높이·이동·시선축, 화각(FOV), 광원과 손·소품 위치를 구체화한다.",
    "각 시간대에 실제 들리는 어구만 한 번 배정하고, 청자·소품 화면에서 원래 화자가 계속 말하면 화면 밖으로 표시한다. 입 모양은 현재 화면에서 말하는 화자에게만 맞춘다. 한 발화의 중간에서 불필요한 멈춤을 만들지 않는다.",
    "지시는 이어갈 구도·동작·시선·광원·소품 상태를 긍정형으로 적는다. 입력에 없는 대사나 사건을 만들지 않는다. 필수 참조나 블로킹 정보가 빠져 실제 출력에 영향을 주면 프롬프트 밖에 확인이 필요한 항목을 적는다.",
    ...globalThis.StudioPromptFinish.koreanRules,
  ];

  function rulesFor(limit = 45) {
    return rules.map(line => line.replaceAll('Happy Wan', limit === 30 ? 'Muse Video 2.0' : 'Happy Wan').replaceAll('45초', limit + '초')).concat(
      '같은 씬과 같은 길이 버전에서 직전 실제 영상 하나를 @VIDEO1로 연결한다. 앞 묶음의 이미지는 모두 같은 번호로 유지하고 새 이미지만 뒤에 붙인다. 화면 밖·동시 발화를 포함해 지금 말하는 주요 인물과 이 회차의 같은 버전에서 두 묶음 이상 말하는 단역만 @AUDIO1부터 붙인다. 한 묶음에서만 말하는 단역의 대사는 그대로 두고 모델 기본 음성으로 발화한다. 이전 대사나 동작을 반복하지 않는다.');
  }

  function sceneContext(scene, notes) {
    if (!scene) return "";
    const rows = scene.rows || [];
    const paragraphIds = new Set(rows.map(row => row.id));
    if (scene.headingParagraphId) paragraphIds.add(scene.headingParagraphId);
    const scopedNotes = (notes || []).filter(note => paragraphIds.has(note.match(/^[^\s·]*/u)?.[0]));
    const markup = document.createElement("template");
    const entries = rows.map(row => {
      markup.innerHTML = row.html || "";
      const required = Array.from(markup.content.querySelectorAll("mark"), mark => mark.textContent);
      const kind = row.kind === "dialogue" ? row.speaker : "지문";
      return "[" + row.id + " " + kind + "] " + row.text +
        (required.length ? "\n원문 강조: " + required.map(text => "「" + text + "」").join(" / ") : "");
    });
    return ["\n\n씬 전체 원문 · 연기 맥락", scene.title, ...entries,
      ...(scopedNotes.length ? ["\n씬에 연결된 원문 메모", ...scopedNotes] : [])].join("\n");
  }

  function formatReferences(references, includeLocations = false) {
    return [...(references || [])].map(ref => {
      const link = ref.url ? (includeLocations ? ref.url : ref.filename || ref.label) :
        ref.castKey ? "힉스필드 Assets · "+ref.filename : "준비 필요";
      return (ref.tag ? ref.tag + " · " : "") + ref.label + " · " + link +
        (ref.attachment_note ? " · " + ref.attachment_note : "");
    }).join("\n");
  }

  function groupRequest({project, episode, scene, notes, group, shots, direction}) {
    let elapsed = 0;
    const flow = shots.map((shot, index) => {
      const begin = elapsed;
      elapsed += Number(shot.duration);
      const c = shot.conti;
      const speech = (c.dialogue || []).map(line => {
        const flags = [line.off_screen && "화면 밖", line.continues && "이어서"].filter(Boolean);
        return line.speaker + (flags.length ? " (" + flags.join(" · ") + ")" : "") +
          " 「" + (line.display_text || line.text) + "」";
      });
      return [(index + 1) + ". " + begin.toFixed(2) + "–" + elapsed.toFixed(2) + "초 (본문 상대 시각)",
        c.frame, c.camera, c.content, c.transition,
        c.previs_blocking && c.detail?.relationship,
        c.previs_blocking?.opening && "블록 프리비즈 시작 배치: " + c.previs_blocking.opening,
        c.previs_blocking?.closing && "블록 프리비즈 끝 배치: " + c.previs_blocking.closing,
        ...speech].filter(Boolean).join("\n");
    });
    const intro = [
      skillRequest.replace('Happy Wan',group.limit===30?'Muse Video 2.0':'Happy Wan'),
      "아래 생성 묶음 하나만 다듬어줘. 씬 전체는 연기와 앞뒤 연결을 파악하는 데 참고해줘.",
      project + " · " + episode + "화 · " + group.display_name + " · " + (group.limit || 45) + "초 버전",
      "생성 길이 " + group.generation_seconds + "초" +
        (group.lead_in_seconds ? " · 앞 확인 구간 " + group.lead_in_seconds + "초" : "") +
        (group.lead_out_seconds ? " · 마지막 컷 여유 " + group.lead_out_seconds + "초" : ""),
      "준비된 참조와 준비할 자료",
      formatReferences(group.references, true) || "참조 목록 없음",
      "제작 콘티 · 대상 컷만",
      ...flow,
      "작성 기준",
      ...rulesFor(group.limit).map(rule => "• " + rule),
    ];
    if (group.text) intro.push("\n현재 생성 묶음 · 시간과 컷별 발음 참고",
      group.text.replace(globalThis.StudioPromptFinish.instructions, "").trim());
    return intro.join("\n\n") + sceneContext(scene, notes) + (direction || "");
  }

  globalThis.StudioHiggsfield = { skillRequest, rules, rulesFor, sceneContext, formatReferences, groupRequest };
})();
