(() => {
  "use strict";
  const holdSeconds = 1;
  const maxSeconds = 45;
  const korean = Object.freeze({
    audio: "지정된 대사와 장면 속 생활음만 들린다. 전 구간 BGM 없음.",
    pace: "인물들은 빠르게 말하지 않는다.",
    heading: "마지막 컷 마무리",
    hold: Object.freeze([
      "마지막 대사와 주요 동작이 끝난 뒤, 같은 구도에서 약 1초 더 이어간다.",
      "인물은 상대를 보던 시선을 유지하고, 말을 마치며 생긴 작은 미소가 자연스럽게 잦아든다.",
      "호흡과 눈 깜빡임은 평소처럼 자연스럽게 이어진다.",
      "카메라는 고정하고, 그 작은 반응이 끝난 뒤 컷한다.",
      "추가 대사나 장면 전환 없이 마무리한다.",
    ]),
  });

  const instructions = [korean.audio, [korean.heading, ...korean.hold].join("\n"), korean.pace].join("\n\n");
  const koreanRules = [
    instructions,
    "인물이 없는 인서트에서는 같은 구도에서 손과 소품의 끝 상태를 유지한다.",
    "Happy Wan 한 묶음은 마지막 컷의 1초 여유를 포함해 최대 45초다. 말의 속도를 높이거나 대사를 줄이지 않는다. 길이가 부족하면 발화나 주요 동작이 끝난 지점에서 묶음을 나눈다. 대본에 지정된 암전이나 제목은 여운이 끝난 뒤 후편집한다.",
  ];
  const api = Object.freeze({ holdSeconds, maxSeconds, korean, instructions, koreanRules });
  globalThis.StudioPromptFinish = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
