(() => {
  "use strict";

  const actorColors = {
    "트랑": "#c86d45",
    "나디아": "#527c73",
    "루카스": "#5277a4",
    "아델": "#956c95",
    "김 선생님": "#586c7c",
    "정 선생님": "#5b6e81",
    "시우": "#476b9b",
    "준영": "#7e8556",
  };

  function applyState(mark, changes, transient) {
    for (const [key, value] of Object.entries(changes || {})) {
      if (!transient.includes(key)) mark[key] = value;
    }
  }

  // Use the same physical stage on return visits. Only the dressing changes.
  // In particular, don't turn the dorm into a single bed on the opposite wall
  // or move the classroom board to the long side of the table for a new angle.
  function dressSet(spec) {
    const source = spec.stage.sharedSet;
    if (!source) return spec.props;
    if (!globalThis.StudioScores?.[source] && typeof module === "object" && module.exports) {
      require("./studio-score-21.js");
      if (source === "2-2") require("./studio-score-22.js");
    }
    const fixtures = source === "2-1" ? globalThis.StudioSetParts?.dorm : globalThis.StudioScores?.[source]?.[0]?.set;
    if (!fixtures) throw new Error(source + "화의 공통 장소 배치를 불러오지 못했습니다.");
    const result = {};
    for (const [kind, x, y, z=0, facing=0, width, depth, height, extra] of fixtures) {
      const key = result[kind] ? kind + "-" + Object.keys(result).length : kind;
      result[key] = { type:"fixture", label:kind, kind, x, y, z, facing, width, depth, height, ...extra, ...spec.props[key] };
    }
    return { ...spec.props, ...result };
  }

  function sceneCuts(spec, byNumber, covered) {
    const actors = new Map(Object.entries(spec.actors).map(([name, mark], index) => [name, {
      pose: "standing", facing: 0, visible: true, ...mark,
      id: spec.id + "-actor-" + (index + 1), name, color: actorColors[name] || mark.color,
    }]));
    const props = new Map(Object.entries(dressSet(spec)).map(([key, mark]) => [key, {
      visible: true, z: 0, ...mark, id: spec.id + "-" + key,
    }]));
    const cuts = [];
    for (const stage of spec.shots) {
      const shot = byNumber.get(stage.n);
      if (!shot || shot.parent !== spec.id || covered.has(shot.id)) {
        throw new Error("3화 프리비즈와 콘티의 컷 번호가 일치하지 않습니다.");
      }
      covered.add(shot.id);
      const lines = shot.conti.dialogue.map(line => ({
        speaker: line.speaker, text: line.display_text || line.text, offScreen: Boolean(line.off_screen),
      }));
      const cast = [...actors.values()].map(mark => {
        const before = { ...mark };
        const next = stage.actors?.[mark.name] || {};
        applyState(mark, next, ["activity", "gesture", "bend", "startDelay", "endAt", "armTarget"]);
        const activity = next.activity || (lines.some(line => line.speaker === mark.name && !line.offScreen) ? "speaking" : "idle");
        return { ...mark, activity: next.gesture ? activity + " " + next.gesture : activity,
          fromX: before.x, fromY: before.y, fromFacing: before.facing, fromPose: before.pose, fromVisible: before.visible,
          startDelay: next.startDelay, endAt: next.endAt, bend: next.bend, armTarget: actors.get(next.armTarget)?.id };
      });
      const placed = [...props].map(([key, mark]) => {
        const before = { ...mark };
        const next = stage.props?.[key] || {};
        applyState(mark, next, ["startDelay", "endAt", "releaseAt", "fall", "arcHeight", "stateAt"]);
        // A carried object goes where its holder goes and turns with them.
        const holder = actors.get(mark.holder);
        if (holder && mark.type !== "fixture") {
          const reach = mark.forwardOffset ?? 0.42, turn = holder.facing * Math.PI / 180;
          const x = holder.x + reach * Math.sin(turn), y = holder.y + reach * Math.cos(turn);
          if (Math.hypot(mark.x - x, mark.y - y) > 0.6) { mark.x = x; mark.y = y; }
        }
        return { ...mark, fromX: before.x, fromY: before.y, fromZ: before.z, fromFacing: before.facing, fromVisible: before.visible,
          fromScreen: before.screen, fromHand: before.hand, fromState: before.state,
          holderId: actors.get(mark.holder)?.id, fromHolderId: actors.get(before.holder)?.id,
          arcHeight: next.arcHeight, startDelay: next.startDelay ?? (next.fall ? 0.33 : undefined),
          endAt: next.endAt ?? next.releaseAt ?? (next.fall ? 0.74 : undefined), stateAt: next.stateAt };
      });
      const { prop, targets, ...camera } = stage.camera;
      const subjects = cast.filter(actor => targets?.includes(actor.name));
      const targetProp = props.get(prop);
      const midpoint = (axis, fallback) => {
        const values = subjects.map(actor => actor[axis]);
        return values.length ? (Math.min(...values) + Math.max(...values)) / 2 : fallback;
      };
      const resolvedCamera = {
        targetX: targetProp?.x ?? midpoint("x", spec.stage.width / 2),
        targetY: targetProp?.y ?? midpoint("y", spec.stage.depth / 2),
        ...camera,
        subjectIds: targetProp ? [targetProp.id] : subjects.map(actor => actor.id),
      };
      cuts.push({ id: shot.id, sceneId: spec.id, number: shot.number, start: shot.start, end: shot.end, duration: shot.duration,
        cast, props: placed, camera: resolvedCamera, dialogue: lines, cue: shot.conti.content, action: shot.conti.content,
        blackout: Boolean(stage.blackout), blackoutAt: stage.blackoutAt });
    }
    return cuts;
  }

  function build(episode) {
    const shots = episode.items.filter(item => item.leaf);
    const byNumber = new Map(shots.map(shot => [shot.number, shot]));
    const covered = new Set();
    const scenes = [];
    const cuts = [];
    for (const spec of staging) {
      const scene = episode.script.scenes.find(item => item.id === spec.id);
      if (!scene) throw new Error("프리비즈 씬에 해당하는 3화 원문을 찾지 못했습니다.");
      const stage = { ...spec.stage, directed:true, setting:spec.stage.time === "night" ? "room-night" : spec.stage.setting };
      scenes.push({ id: spec.id, title: scene.title, stage });
      const group=sceneCuts(spec, byNumber, covered);
      globalThis.StudioPrevisPlan?.frameInteractions?.(group,stage);
      globalThis.StudioPrevisPlan?.directCoverage?.(group, scene.title, true);
      for (const cut of group) globalThis.StudioPrevisPlan?.labelShot?.(byNumber.get(cut.number), cut);
      cuts.push(...group);
    }
    if (shots.length !== cuts.length || shots.some((shot, index) => shot.id !== cuts[index].id)) {
      throw new Error("3화 프리비즈의 전체 컷 순서를 콘티와 맞춰 주세요.");
    }
    return { scenes, cuts };
  }
  // The selfie lens is the viewer in shots 58–61. Keep its desk mark
  // through the switch to the stop-button insert, without filming the lens itself.
  const staging = [
  {
    "id": "S301",
    "stage": {
      "width": 10,
      "depth": 6,
      "setting": "room",
      "time": "morning",
      "sharedSet": "2-1"
    },
    "actors": {
      "나디아": {
        "x": 4.12,
        "y": 3.19,
        "facing": -80,
        "pose": "standing",
        "color": "#81a99a"
      },
      "트랑": {
        "x": 5.42,
        "y": 5.31,
        "facing": -125,
        "pose": "standing",
        "color": "#799cca"
      }
    },
    "props": {
      "familyFrame": {
        "label": "트랑 가족사진 액자",
        "kind": "frame",
        "type": "handheld",
        "x": 3.53,
        "y": 3.73,
        "z": 0.87,
        "width": 0.4,
        "depth": 0.065,
        "height": 0.31,
        "size": 0.52,
        "photoKey": "trang-family",
        "photoPeople": [
          "어머니",
          "아버지",
          "트랑",
          "언니",
          "남동생"
        ],
        "facing": 90
      },
      "bag": {
        "label": "나디아 가방",
        "kind": "bag",
        "type": "handheld",
        "x": 3.34,
        "y": 2.91,
        "z": 0.87,
        "width": 0.39,
        "depth": 0.21,
        "height": 0.39,
        "size": 0.38,
        "color": "#5b6f89",
        "facing": 90,
        "forwardOffset": -0.265,
        "sideOffset": 0,
        "holderHeight": 0.88
      },
      "book": {
        "label": "책",
        "kind": "book",
        "type": "handheld",
        "x": 3.38,
        "y": 3.34,
        "z": 0.87,
        "width": 0.31,
        "depth": 0.25,
        "height": 0.05,
        "size": 0.26,
        "facing": 90
      },
      "trangPhone": {
        "label": "트랑 휴대폰",
        "kind": "phone",
        "type": "handheld",
        "x": 5.13,
        "y": 3.63,
        "z": 0.98,
        "width": 0.14,
        "depth": 0.04,
        "height": 0.24,
        "size": 0.18,
        "visible": false
      }
    },
    "shots": [
      {
        "n": 1,
        "camera": {
          "targets": [
            "나디아",
            "트랑"
          ],
          "fov": 63,
          "framing": "실내 전체숏",
          "targetX": 4.89,
          "targetY": 3.5,
          "targetZ": 1.03,
          "mode": "wide",
          "yaw": -5,
          "pitch": 12,
          "span": 5.85
        },
        "actors": {
          "나디아": {
            "activity": "reach"
          },
          "트랑": {
            "activity": "gesture"
          }
        }
      },
      {
        "n": 2,
        "camera": {
          "targets": [
            "트랑",
            "나디아"
          ],
          "fov": 47,
          "framing": "문 쪽 사선 투숏",
          "targetX": 4.91,
          "targetY": 4.24,
          "targetZ": 1.18,
          "mode": "two",
          "yaw": -24,
          "pitch": 7,
          "span": 4.8
        },
        "actors": {
          "트랑": {
            "activity": "speaking"
          },
          "나디아": {
            "activity": "reach"
          }
        },
        "props": {
          "book": {
            "holder": null,
            "visible": false,
            "x": 3.34,
            "y": 2.91,
            "z": 1.02,
            "endAt": 0.98
          }
        }
      },
      {
        "n": 3,
        "camera": {
          "prop": "familyFrame",
          "fov": 29,
          "framing": "책상 높이 인서트",
          "track": false,
          "overlay": false,
          "targetX": 3.76,
          "targetY": 3.57,
          "targetZ": 0.63,
          "mode": "insert",
          "yaw": 63,
          "pitch": 24,
          "span": 2.38
        },
        "actors": {
          "나디아": {
            "x": 4.09,
            "y": 3.19,
            "facing": 107,
            "activity": "reach"
          }
        },
        "props": {
          "familyFrame": {
            "x": 3.9,
            "y": 3.66,
            "z": 0.02,
            "holder": null,
            "fall": true,
            "facing": 85,
            "startDelay": 0.39,
            "endAt": 0.84,
            "arcHeight": 0.09
          },
          "bag": {
            "holder": "나디아",
            "attachPoint": "back",
            "endAt": 0.56
          }
        }
      },
      {
        "n": 4,
        "camera": {
          "targets": [
            "나디아"
          ],
          "fov": 47,
          "framing": "낮은 사선 미디엄",
          "targetX": 4.08,
          "targetY": 3.35,
          "targetZ": 0.87,
          "mode": "medium",
          "yaw": 25,
          "pitch": 6,
          "span": 3.91
        },
        "actors": {
          "나디아": {
            "facing": -24,
            "activity": "bend reach",
            "bend": 0.64
          }
        },
        "props": {
          "familyFrame": {
            "holder": "나디아",
            "z": 0.94,
            "hand": "left",
            "holderHeight": 1.07,
            "startDelay": 0.47,
            "endAt": 0.95
          }
        }
      },
      {
        "n": 5,
        "camera": {
          "prop": "familyFrame",
          "fov": 29,
          "framing": "액자 가까이 인서트",
          "targetZ": 1.2,
          "overlay": true,
          "mode": "insert",
          "yaw": -9,
          "pitch": 21,
          "span": 1.27
        },
        "actors": {
          "나디아": {
            "activity": "gesture",
            "facing": 65
          },
          "트랑": {
            "x": 5.26,
            "y": 3.64,
            "facing": -110,
            "activity": "walk",
            "endAt": 0.55
          }
        },
        "props": {
          "familyFrame": {
            "pointTarget": "어머니",
            "points": [
              "어머니"
            ]
          }
        }
      },
      {
        "n": 6,
        "camera": {
          "targets": [
            "나디아",
            "트랑"
          ],
          "fov": 47,
          "framing": "액자 너머 투숏",
          "targetX": 4.68,
          "targetY": 3.4,
          "targetZ": 1.26,
          "mode": "two",
          "yaw": -9,
          "pitch": 8,
          "span": 2.69
        },
        "actors": {
          "나디아": {
            "activity": "gesture"
          },
          "트랑": {
            "activity": "speaking"
          }
        },
        "props": {
          "familyFrame": {
            "pointTarget": "아버지",
            "points": [
              "아버지"
            ]
          }
        }
      },
      {
        "n": 7,
        "camera": {
          "targets": [
            "트랑"
          ],
          "fov": 47,
          "framing": "나디아 어깨 너머 트랑",
          "targetX": 5.07,
          "targetY": 3.6,
          "targetZ": 1.35,
          "mode": "ots",
          "yaw": -78,
          "pitch": 5,
          "span": 2.29
        },
        "actors": {
          "나디아": {
            "activity": "speaking"
          },
          "트랑": {
            "facing": -111,
            "activity": "speaking"
          }
        },
        "props": {
          "familyFrame": {
            "pointTarget": null,
            "points": []
          }
        }
      },
      {
        "n": 8,
        "camera": {
          "targets": [
            "나디아",
            "트랑"
          ],
          "fov": 63,
          "framing": "출입문 쪽 미디엄 와이드",
          "targetX": 4.81,
          "targetY": 4.59,
          "targetZ": 0.95,
          "mode": "wide",
          "yaw": -41,
          "pitch": 12,
          "span": 5.21
        },
        "actors": {
          "트랑": {
            "x": 5.58,
            "y": 6.2,
            "facing": 6,
            "activity": "run",
            "startDelay": 0.25,
            "visible": false
          },
          "나디아": {
            "x": 5.1,
            "y": 5.71,
            "facing": 23,
            "activity": "run",
            "startDelay": 0.47,
            "visible": false
          }
        },
        "props": {
          "familyFrame": {
            "holder": null,
            "x": 3.53,
            "y": 3.73,
            "z": 0.87,
            "releaseAt": 0.31,
            "facing": 90
          },
          "trangPhone": {
            "holder": "트랑",
            "visible": true
          }
        }
      }
    ]
  },
  {
    "id": "S302",
    "stage": {
      "width": 10,
      "depth": 6,
      "setting": "classroom",
      "time": "day",
      "sharedSet": "2-2"
    },
    "actors": {
      "김 선생님": {
        "x": 7.52,
        "y": 2.55,
        "facing": -82,
        "pose": "standing",
        "color": "#9f91b8"
      },
      "트랑": {
        "x": 5.55,
        "y": 1.82,
        "facing": 33,
        "pose": "standing",
        "color": "#799cca"
      },
      "나디아": {
        "x": 4.1,
        "y": 1.98,
        "facing": 45,
        "pose": "seated",
        "color": "#81a99a"
      },
      "루카스": {
        "x": 5.75,
        "y": 4.02,
        "facing": 136,
        "pose": "seated",
        "color": "#d5ae64"
      },
      "아델": {
        "x": 4.42,
        "y": 4.02,
        "facing": 117,
        "pose": "seated",
        "color": "#c3899a"
      }
    },
    "props": {
      "board": {
        "label": "가족 소개하기",
        "title": "가족 소개하기",
        "rows": [
          "할아버지 · 할머니",
          "아버지 · 어머니",
          "형 · 오빠 · 누나 · 언니 · 남동생 · 여동생"
        ]
      },
      "lucasPhone": {
        "label": "루카스 가족사진 휴대폰",
        "kind": "phone",
        "type": "handheld",
        "x": 5.57,
        "y": 3.42,
        "z": 0.87,
        "width": 0.19,
        "depth": 0.028,
        "height": 0.12,
        "size": 0.42,
        "photoKey": "lucas-family",
        "photoPeople": [
          "할머니",
          "아버지",
          "형",
          "누나",
          "루카스"
        ],
        "visible": false,
        "positioned": true,
        "facing": 180
      },
      "trangPad": {
        "type": "fixture",
        "kind": "notebook",
        "label": "공책",
        "x": 5.55,
        "y": 2.64,
        "z": 0.87,
        "facing": 0
      },
      "nadiaPad": {
        "type": "fixture",
        "kind": "notebook",
        "label": "공책",
        "x": 4.1,
        "y": 2.64,
        "z": 0.87,
        "facing": 0
      },
      "adelePad": {
        "type": "fixture",
        "kind": "notebook",
        "label": "공책",
        "x": 4.42,
        "y": 3.34,
        "z": 0.87,
        "facing": 180
      },
      "lucasPad": {
        "type": "fixture",
        "kind": "notebook",
        "label": "공책",
        "x": 5.9,
        "y": 3.34,
        "z": 0.87,
        "facing": 180
      }
    },
    "shots": [
      {
        "n": 9,
        "camera": {
          "targets": [
            "김 선생님",
            "트랑",
            "나디아",
            "루카스",
            "아델"
          ],
          "fov": 63,
          "framing": "교실 정면 와이드",
          "targetX": 5.5,
          "targetY": 3.07,
          "targetZ": 1.08,
          "mode": "wide",
          "yaw": -63,
          "pitch": 11,
          "span": 6.95
        },
        "actors": {
          "트랑": {
            "y": 1.98,
            "pose": "seated",
            "activity": "sit"
          }
        }
      },
      {
        "n": 10,
        "camera": {
          "prop": "board",
          "fov": 29,
          "framing": "칠판 인서트",
          "targetZ": 1.56,
          "overlay": true,
          "mode": "insert",
          "yaw": -90,
          "pitch": 2,
          "span": 4.46
        }
      },
      {
        "n": 11,
        "camera": {
          "targets": [
            "김 선생님"
          ],
          "fov": 47,
          "framing": "교탁 옆 선생님 미디엄",
          "targetZ": 1.26,
          "mode": "medium",
          "yaw": -62,
          "pitch": 6,
          "span": 2.69
        },
        "actors": {
          "김 선생님": {
            "facing": -52,
            "activity": "gesture"
          },
          "루카스": {
            "activity": "reach",
            "facing": -174
          },
          "트랑": {
            "facing": 6
          },
          "나디아": {
            "facing": 39
          },
          "아델": {
            "facing": 106
          }
        },
        "props": {
          "lucasPhone": {
            "visible": true,
            "holder": "루카스",
            "z": 1.12,
            "endAt": 0.86
          }
        }
      },
      {
        "n": 12,
        "camera": {
          "targets": [
            "루카스",
            "트랑"
          ],
          "fov": 47,
          "framing": "루카스와 맞은편 사선 투숏",
          "targetZ": 1.02,
          "mode": "two",
          "yaw": -91,
          "pitch": 10,
          "span": 3.35
        },
        "actors": {
          "루카스": {
            "activity": "gesture",
            "gesture": "five"
          }
        }
      },
      {
        "n": 13,
        "camera": {
          "prop": "lucasPhone",
          "fov": 29,
          "framing": "휴대폰 위 인서트",
          "targetZ": 1.18,
          "overlay": true,
          "mode": "insert",
          "yaw": -119,
          "pitch": 27,
          "span": 0.79
        },
        "actors": {
          "루카스": {
            "activity": "gesture"
          },
          "트랑": {
            "activity": "reach"
          }
        },
        "props": {
          "lucasPhone": {
            "pointTarget": "아버지",
            "points": [
              "아버지"
            ]
          }
        }
      },
      {
        "n": 14,
        "camera": {
          "prop": "lucasPhone",
          "fov": 29,
          "framing": "화면 가까운 인서트",
          "targetZ": 1.18,
          "overlay": true,
          "mode": "insert",
          "yaw": -119,
          "pitch": 27,
          "span": 0.79
        },
        "actors": {
          "루카스": {
            "activity": "gesture",
            "facing": -122
          },
          "트랑": {
            "activity": "gesture"
          },
          "아델": {
            "facing": 84
          }
        },
        "props": {
          "lucasPhone": {
            "pointTarget": "누나",
            "points": [
              "할머니",
              "누나"
            ]
          }
        }
      },
      {
        "n": 15,
        "camera": {
          "targets": [
            "아델",
            "루카스"
          ],
          "fov": 47,
          "framing": "아델·루카스 사선 투숏",
          "targetZ": 1.03,
          "mode": "two",
          "yaw": -33,
          "pitch": 9,
          "span": 2.7
        },
        "actors": {
          "아델": {
            "facing": 79,
            "activity": "speaking"
          },
          "루카스": {
            "facing": -111,
            "activity": "gesture"
          }
        },
        "props": {
          "lucasPhone": {
            "pointTarget": "형",
            "points": [
              "형"
            ]
          }
        }
      },
      {
        "n": 16,
        "camera": {
          "targets": [
            "루카스"
          ],
          "fov": 47,
          "framing": "아델 어깨 너머 루카스",
          "targetX": 5.54,
          "targetY": 4.02,
          "targetZ": 1.08,
          "mode": "ots",
          "yaw": -58,
          "pitch": 7,
          "span": 2.39
        },
        "actors": {
          "루카스": {
            "facing": -99,
            "activity": "speaking"
          },
          "아델": {
            "activity": "speaking"
          }
        },
        "props": {
          "lucasPhone": {
            "pointTarget": null
          }
        }
      },
      {
        "n": 17,
        "camera": {
          "targets": [
            "트랑",
            "나디아"
          ],
          "fov": 47,
          "framing": "맞은편 청자 미디엄",
          "targetZ": 1.04,
          "mode": "two",
          "yaw": -36,
          "pitch": 7,
          "span": 2.86
        },
        "actors": {
          "트랑": {
            "activity": "react"
          },
          "나디아": {
            "activity": "react"
          },
          "루카스": {
            "activity": "speaking"
          }
        }
      },
      {
        "n": 18,
        "camera": {
          "targets": [
            "루카스",
            "나디아"
          ],
          "fov": 47,
          "framing": "루카스·나디아 투숏",
          "targetZ": 1.04,
          "mode": "two",
          "yaw": -54,
          "pitch": 12,
          "span": 3.95
        },
        "actors": {
          "루카스": {
            "facing": -141,
            "activity": "speaking"
          },
          "나디아": {
            "facing": 39,
            "activity": "speaking"
          }
        }
      },
      {
        "n": 19,
        "camera": {
          "prop": "lucasPhone",
          "fov": 29,
          "framing": "폰 화면 인서트",
          "motion": "push",
          "targetZ": 1.18,
          "overlay": true,
          "mode": "insert",
          "yaw": -119,
          "pitch": 27,
          "span": 0.79
        },
        "actors": {
          "루카스": {
            "activity": "reach",
            "gesture": "pinch"
          }
        },
        "props": {
          "lucasPhone": {
            "pointTarget": "누나",
            "points": [
              "누나"
            ],
            "screenZoom": 1.65
          }
        }
      }
    ]
  },
  {
    "id": "S303",
    "stage": {
      "width": 10,
      "depth": 7,
      "setting": "hallway"
    },
    "actors": {
      "트랑": {
        "x": 6.71,
        "y": 6.65,
        "facing": -135
      },
      "나디아": {
        "x": 6.87,
        "y": 6.01,
        "facing": -138
      },
      "아델": {
        "x": 6.91,
        "y": 5.3,
        "facing": -132
      },
      "정 선생님": {
        "x": 5.05,
        "y": 0.18,
        "facing": 0
      },
      "루카스": {
        "x": 7.11,
        "y": 3.42,
        "facing": -168,
        "visible": false
      }
    },
    "props": {
      "classroomDoor": {
        "label": "교실 문",
        "kind": "door",
        "type": "fixture",
        "x": 7.35,
        "y": 5.98,
        "width": 1.65,
        "depth": 0.16,
        "height": 2.35,
        "visible": true,
        "facing": 90
      },
      "parcel": {
        "label": "소포 · From Emma",
        "kind": "parcel",
        "type": "handheld",
        "x": 5.05,
        "y": 0.48,
        "z": 1,
        "width": 0.42,
        "depth": 0.36,
        "height": 0.23,
        "holder": "정 선생님",
        "hand": "left",
        "forwardOffset": 0.47,
        "visible": true,
        "state": "닫힘",
        "screen": "From Emma",
        "sideOffset": 0.16,
        "holderHeight": 0.94
      },
      "adelePhone": {
        "label": "아델 휴대폰",
        "kind": "phone",
        "type": "handheld",
        "x": 4.88,
        "y": 3.88,
        "z": 1,
        "width": 0.15,
        "depth": 0.07,
        "height": 0.25,
        "holder": "아델",
        "hand": "right",
        "forwardOffset": 0.48,
        "heightOffset": -0.02,
        "visible": false,
        "screen": "자매 사진 · 오른쪽이 언니",
        "photoKey": "adele-sister",
        "photoPeople": [
          "아델",
          "언니"
        ],
        "sideOffset": 0.19
      },
      "magazine": {
        "label": "아델 언니가 실린 잡지",
        "kind": "magazine",
        "type": "handheld",
        "x": 4.86,
        "y": 4.2,
        "z": 1.06,
        "width": 0.36,
        "depth": 0.06,
        "height": 0.43,
        "holder": null,
        "hand": "right",
        "forwardOffset": 0.41,
        "heightOffset": -0.02,
        "visible": false,
        "state": "표지",
        "photoPeople": [
          "언니"
        ]
      }
    },
    "shots": [
      {
        "n": 20,
        "camera": {
          "targets": [
            "트랑",
            "나디아",
            "아델",
            "정 선생님"
          ],
          "fov": 63,
          "framing": "복도 전체숏",
          "targetX": 5.46,
          "targetY": 3.09,
          "targetZ": 0.97,
          "mode": "wide",
          "yaw": -126,
          "pitch": 11,
          "span": 8.3
        },
        "actors": {
          "트랑": {
            "x": 4.24,
            "y": 4.91,
            "facing": -140,
            "activity": "walk"
          },
          "나디아": {
            "x": 5.68,
            "y": 4.9,
            "facing": -144,
            "activity": "walk"
          },
          "아델": {
            "x": 5.0,
            "y": 3.63,
            "facing": -180,
            "activity": "walk"
          },
          "정 선생님": {
            "x": 5.03,
            "y": 2.23,
            "facing": -18,
            "activity": "walk"
          }
        }
      },
      {
        "n": 21,
        "camera": {
          "targets": [
            "아델",
            "정 선생님"
          ],
          "fov": 47,
          "framing": "사선 투숏",
          "targetZ": 1.22,
          "mode": "two",
          "yaw": -120,
          "pitch": 8,
          "span": 2.95
        },
        "actors": {
          "트랑": {
            "facing": 148,
            "activity": "listen"
          },
          "나디아": {
            "facing": -142,
            "activity": "listen"
          },
          "아델": {
            "facing": -179,
            "activity": "reach"
          },
          "정 선생님": {
            "facing": -18,
            "activity": "reach"
          }
        },
        "props": {
          "parcel": {
            "holder": "아델",
            "hand": "left",
            "startDelay": 0.19,
            "endAt": 0.74
          }
        }
      },
      {
        "n": 22,
        "camera": {
          "prop": "parcel",
          "fov": 28,
          "framing": "소포 라벨 인서트",
          "targetZ": 1.06,
          "overlay": true,
          "mode": "insert",
          "yaw": -118,
          "pitch": 32,
          "span": 1.03
        },
        "actors": {
          "트랑": {
            "activity": "look"
          },
          "아델": {
            "activity": "hold"
          },
          "정 선생님": {
            "activity": "hold"
          }
        }
      },
      {
        "n": 23,
        "camera": {
          "targets": [
            "트랑",
            "나디아"
          ],
          "fov": 47,
          "framing": "미디엄 투숏",
          "targetZ": 1.25,
          "mode": "two",
          "yaw": -144,
          "pitch": 6,
          "span": 2.7
        },
        "actors": {
          "트랑": {
            "facing": 139,
            "activity": "speak"
          },
          "나디아": {
            "facing": -146,
            "activity": "speak"
          },
          "아델": {
            "facing": -24,
            "activity": "listen"
          },
          "정 선생님": {
            "x": 5.07,
            "y": -1.12,
            "facing": -180,
            "activity": "walk",
            "visible": false
          }
        }
      },
      {
        "n": 24,
        "camera": {
          "prop": "adelePhone",
          "fov": 29,
          "framing": "휴대폰 화면 인서트",
          "targetZ": 1.27,
          "overlay": true,
          "mode": "insert",
          "yaw": -145,
          "pitch": 21,
          "span": 0.95
        },
        "actors": {
          "트랑": {
            "facing": 143,
            "activity": "listen"
          },
          "나디아": {
            "facing": -147,
            "activity": "listen"
          },
          "아델": {
            "facing": -27,
            "activity": "gesture"
          }
        },
        "props": {
          "adelePhone": {
            "holder": "아델",
            "hand": "right",
            "visible": true,
            "heightOffset": -0.02
          }
        }
      },
      {
        "n": 25,
        "camera": {
          "targets": [
            "트랑",
            "나디아",
            "아델"
          ],
          "fov": 47,
          "framing": "미디엄 쓰리숏",
          "targetX": 4.88,
          "targetY": 4.4,
          "targetZ": 1.21,
          "mode": "group",
          "yaw": -128,
          "pitch": 9,
          "span": 3.69
        },
        "actors": {
          "트랑": {
            "facing": 140,
            "activity": "gesture"
          },
          "나디아": {
            "activity": "speak"
          },
          "아델": {
            "activity": "react"
          }
        },
        "props": {
          "adelePhone": {
            "heightOffset": -0.02
          }
        }
      },
      {
        "n": 26,
        "camera": {
          "prop": "parcel",
          "fov": 29,
          "framing": "상자와 잡지 인서트",
          "overlay": false,
          "targetZ": 1.23,
          "mode": "insert",
          "yaw": -133,
          "pitch": 32,
          "span": 1.78
        },
        "actors": {
          "트랑": {
            "activity": "listen"
          },
          "나디아": {
            "activity": "listen"
          },
          "아델": {
            "facing": -27,
            "activity": "reach"
          }
        },
        "props": {
          "adelePhone": {
            "visible": false
          },
          "parcel": {
            "state": "열림"
          },
          "magazine": {
            "visible": true,
            "holder": "아델",
            "state": "장 넘김",
            "startDelay": 0.34
          }
        }
      },
      {
        "n": 27,
        "camera": {
          "targets": [
            "아델"
          ],
          "fov": 47,
          "framing": "인물과 잡지 미디엄",
          "targetX": 4.95,
          "targetY": 3.77,
          "targetZ": 1.28,
          "mode": "medium",
          "yaw": -112,
          "pitch": 7,
          "span": 2.42
        },
        "actors": {
          "아델": {
            "facing": -27,
            "activity": "gesture"
          }
        },
        "props": {
          "magazine": {
            "state": "아델 언니 모델 사진",
            "screen": "언니 모델 사진",
            "photoKey": "adele-sister"
          }
        }
      },
      {
        "n": 28,
        "camera": {
          "targets": [
            "나디아"
          ],
          "fov": 47,
          "framing": "잡지 너머 나디아 미디엄",
          "targetX": 5.67,
          "targetY": 4.79,
          "targetZ": 1.32,
          "mode": "medium",
          "yaw": -124,
          "pitch": 5,
          "span": 2.12
        },
        "actors": {
          "나디아": {
            "facing": -143,
            "activity": "react"
          },
          "아델": {
            "activity": "hold"
          }
        }
      },
      {
        "n": 29,
        "camera": {
          "targets": [
            "루카스",
            "아델",
            "트랑",
            "나디아"
          ],
          "fov": 58,
          "framing": "복도 사선 미디엄 와이드",
          "targetX": 5.49,
          "targetY": 4.07,
          "targetZ": 0.99,
          "mode": "wide",
          "yaw": -128,
          "pitch": 12,
          "span": 5.62
        },
        "actors": {
          "루카스": {
            "x": 6.17,
            "y": 3.2,
            "facing": -70,
            "visible": true,
            "activity": "walk reach",
            "endAt": 0.6
          },
          "아델": {
            "facing": 128,
            "activity": "react"
          },
          "나디아": {
            "facing": 160,
            "activity": "listen"
          },
          "트랑": {
            "facing": 122,
            "activity": "listen"
          }
        },
        "props": {
          "magazine": {
            "holder": "루카스",
            "hand": "right",
            "startDelay": 0.54,
            "endAt": 0.94
          }
        }
      },
      {
        "n": 30,
        "camera": {
          "targets": [
            "루카스",
            "아델"
          ],
          "fov": 47,
          "framing": "측면 투숏",
          "targetZ": 1.23,
          "mode": "two",
          "yaw": -159,
          "pitch": 7,
          "span": 2.76
        },
        "actors": {
          "루카스": {
            "facing": -71,
            "activity": "speak"
          },
          "아델": {
            "facing": 109,
            "activity": "speak"
          }
        }
      },
      {
        "n": 31,
        "camera": {
          "targets": [
            "트랑",
            "나디아"
          ],
          "fov": 47,
          "framing": "루카스 너머 반응 투숏",
          "targetZ": 1.27,
          "mode": "two",
          "yaw": -142,
          "pitch": 6,
          "span": 2.98
        },
        "actors": {
          "루카스": {
            "facing": -69,
            "activity": "react"
          },
          "아델": {
            "activity": "hold"
          },
          "트랑": {
            "facing": 106,
            "activity": "react"
          },
          "나디아": {
            "facing": -109,
            "activity": "react"
          }
        }
      }
    ]
  },
  {
    "id": "S304",
    "stage": {
      "width": 12,
      "depth": 6.5,
      "setting": "campus"
    },
    "actors": {
      "트랑": {
        "x": 2.15,
        "y": 2.65,
        "facing": 90
      },
      "나디아": {
        "x": 2.05,
        "y": 3.68,
        "facing": 90
      },
      "시우": {
        "x": 6.4,
        "y": 3.24,
        "facing": 90
      }
    },
    "props": {
      "trangPhone": {
        "label": "트랑 휴대폰 · 가족사진",
        "kind": "phone",
        "type": "handheld",
        "x": 7.5,
        "y": 2.55,
        "z": 1,
        "width": 0.15,
        "depth": 0.07,
        "height": 0.25,
        "holder": "트랑",
        "hand": "right",
        "forwardOffset": 0.25,
        "heightOffset": 0.2,
        "visible": false,
        "screen": "트랑의 가족사진",
        "photoKey": "trang-family",
        "photoPeople": [
          "어머니",
          "아버지",
          "트랑",
          "언니",
          "남동생"
        ]
      },
      "nadiaPhone": {
        "label": "나디아 휴대폰 · 가족사진",
        "kind": "phone",
        "type": "handheld",
        "x": 7.4,
        "y": 3.75,
        "z": 1,
        "width": 0.15,
        "depth": 0.07,
        "height": 0.25,
        "holder": "나디아",
        "hand": "right",
        "forwardOffset": 0.27,
        "heightOffset": 0.2,
        "visible": false,
        "screen": "나디아의 가족사진",
        "photoKey": "nadia-family",
        "photoPeople": [
          "오빠",
          "나디아",
          "여동생"
        ]
      }
    },
    "shots": [
      {
        "n": 32,
        "camera": {
          "targets": [
            "트랑",
            "나디아",
            "시우"
          ],
          "fov": 63,
          "framing": "캠퍼스 이동 전체숏",
          "motion": "pan",
          "targetX": 5.91,
          "targetY": 3.23,
          "targetZ": 1.02,
          "mode": "wide",
          "yaw": 134,
          "pitch": 12,
          "span": 7.2,
          "fromTargetX": 4.25
        },
        "actors": {
          "트랑": {
            "x": 3.8,
            "activity": "walk"
          },
          "나디아": {
            "x": 3.62,
            "activity": "walk"
          },
          "시우": {
            "x": 8.05,
            "activity": "walk"
          }
        }
      },
      {
        "n": 33,
        "camera": {
          "targets": [
            "트랑",
            "나디아"
          ],
          "fov": 47,
          "framing": "걸음을 따르는 미디엄 투숏",
          "motion": "pan",
          "targetX": 5.3,
          "targetY": 3.16,
          "targetZ": 1.21,
          "mode": "two",
          "yaw": 135,
          "pitch": 8,
          "span": 3.35,
          "fromTargetX": 3.78
        },
        "actors": {
          "트랑": {
            "x": 5.28,
            "facing": 81,
            "activity": "gesture"
          },
          "나디아": {
            "x": 5.08,
            "facing": 98,
            "activity": "gesture"
          },
          "시우": {
            "x": 8.83,
            "activity": "walk"
          }
        }
      },
      {
        "n": 34,
        "camera": {
          "targets": [
            "트랑",
            "나디아",
            "시우"
          ],
          "fov": 58,
          "framing": "반대 방향 미디엄 와이드",
          "targetX": 7.92,
          "targetY": 3.16,
          "targetZ": 1.07,
          "mode": "wide",
          "yaw": 137,
          "pitch": 8,
          "span": 5.9,
          "fromTargetX": 6.83
        },
        "actors": {
          "트랑": {
            "x": 7.33,
            "y": 2.56,
            "facing": 65,
            "activity": "walk"
          },
          "나디아": {
            "x": 7.14,
            "y": 3.79,
            "facing": 108,
            "activity": "walk"
          },
          "시우": {
            "x": 8.88,
            "y": 3.24,
            "facing": 246,
            "activity": "react"
          }
        }
      },
      {
        "n": 35,
        "camera": {
          "targets": [
            "트랑"
          ],
          "fov": 47,
          "framing": "시우 어깨 너머 트랑 미디엄",
          "targetX": 7.48,
          "targetY": 2.7,
          "targetZ": 1.25,
          "mode": "ots",
          "yaw": 120,
          "pitch": 5,
          "span": 2.64
        },
        "actors": {
          "트랑": {
            "activity": "react"
          },
          "나디아": {
            "activity": "listen"
          },
          "시우": {
            "activity": "hold"
          }
        }
      },
      {
        "n": 36,
        "camera": {
          "targets": [
            "시우",
            "트랑"
          ],
          "fov": 47,
          "framing": "사선 미디엄 투숏",
          "targetZ": 1.19,
          "mode": "two",
          "yaw": 151,
          "pitch": 7,
          "span": 2.91
        },
        "actors": {
          "트랑": {
            "facing": 66,
            "activity": "listen"
          },
          "시우": {
            "facing": 247,
            "activity": "speak"
          }
        }
      },
      {
        "n": 37,
        "camera": {
          "targets": [
            "트랑"
          ],
          "fov": 41,
          "framing": "트랑 미디엄",
          "targetZ": 1.34,
          "mode": "medium",
          "yaw": 126,
          "pitch": 5,
          "span": 2.15
        },
        "actors": {
          "트랑": {
            "activity": "gesture"
          },
          "시우": {
            "activity": "hold"
          }
        }
      },
      {
        "n": 38,
        "camera": {
          "targets": [
            "트랑",
            "시우"
          ],
          "fov": 47,
          "framing": "트랑과 시우 휴대폰 투숏",
          "targetZ": 1.2,
          "mode": "two",
          "yaw": 152,
          "pitch": 10,
          "span": 2.98
        },
        "actors": {
          "트랑": {
            "facing": 71,
            "activity": "reach"
          },
          "시우": {
            "facing": 242,
            "activity": "gesture"
          }
        },
        "props": {
          "trangPhone": {
            "visible": true
          }
        }
      },
      {
        "n": 39,
        "camera": {
          "targets": [
            "나디아",
            "트랑",
            "시우"
          ],
          "fov": 47,
          "framing": "나디아가 들어오는 미디엄 쓰리숏",
          "targetX": 7.9,
          "targetY": 3.1,
          "targetZ": 1.16,
          "mode": "group",
          "yaw": 139,
          "pitch": 9,
          "span": 3.85
        },
        "actors": {
          "트랑": {
            "facing": 66,
            "activity": "speak"
          },
          "나디아": {
            "facing": 112,
            "activity": "react"
          },
          "시우": {
            "facing": 247,
            "activity": "speak"
          }
        }
      },
      {
        "n": 40,
        "camera": {
          "targets": [
            "시우",
            "나디아"
          ],
          "fov": 47,
          "framing": "시우와 나디아 사선 투숏",
          "targetZ": 1.24,
          "mode": "two",
          "yaw": 157,
          "pitch": 8,
          "span": 3.17
        },
        "actors": {
          "트랑": {
            "facing": 52,
            "activity": "listen"
          },
          "시우": {
            "facing": -93,
            "activity": "speak"
          },
          "나디아": {
            "facing": 106,
            "activity": "reach"
          }
        },
        "props": {
          "trangPhone": {
            "visible": false
          },
          "nadiaPhone": {
            "visible": true
          }
        }
      },
      {
        "n": 41,
        "camera": {
          "targets": [
            "시우",
            "트랑"
          ],
          "fov": 47,
          "framing": "나디아 휴대폰 너머 투숏",
          "targetZ": 1.22,
          "mode": "two",
          "yaw": 155,
          "pitch": 8,
          "span": 3.42
        },
        "actors": {
          "트랑": {
            "facing": 61,
            "activity": "listen"
          },
          "시우": {
            "facing": -99,
            "activity": "speak"
          },
          "나디아": {
            "facing": 135,
            "activity": "gesture"
          }
        }
      }
    ]
  },
  {
    "id": "S305",
    "stage": {
      "width": 10,
      "depth": 6,
      "setting": "field"
    },
    "actors": {
      "트랑": {
        "x": 3.95,
        "y": 4.58,
        "facing": 114,
        "pose": "seated"
      },
      "시우": {
        "x": 5.1,
        "y": 4.58,
        "facing": 180,
        "pose": "seated"
      },
      "나디아": {
        "x": 6.2,
        "y": 4.58,
        "facing": -107,
        "pose": "seated"
      },
      "준영": {
        "x": 1.06,
        "y": 0.22,
        "facing": 32,
        "pose": "standing",
        "visible": false
      }
    },
    "props": {
      "bench": {
        "label": "운동장 옆 벤치",
        "kind": "bench",
        "type": "fixture",
        "x": 5.07,
        "y": 4.8,
        "z": 0,
        "width": 3.64,
        "depth": 0.7,
        "height": 0.46
      },
      "phone": {
        "label": "시우 휴대폰",
        "kind": "phone",
        "type": "handheld",
        "x": 4.92,
        "y": 4.25,
        "z": 0.83,
        "width": 0.15,
        "depth": 0.04,
        "height": 0.25,
        "holder": "시우",
        "hand": "left",
        "photoKey": "siwoo-family",
        "photoPeople": [
          "여동생"
        ],
        "screen": "여동생"
      },
      "football": {
        "label": "축구공",
        "kind": "ball",
        "type": "handheld",
        "x": 1.08,
        "y": 0.43,
        "z": 1.16,
        "size": 0.26,
        "width": 0.26,
        "depth": 0.26,
        "height": 0.26,
        "holder": null,
        "visible": false,
        "sideOffset": 0.04,
        "forwardOffset": 0.51,
        "holderHeight": 0.99
      }
    },
    "shots": [
      {
        "n": 42,
        "camera": {
          "targets": [
            "트랑",
            "시우",
            "나디아"
          ],
          "fov": 63,
          "framing": "운동장과 벤치 와이드",
          "targetX": 5.05,
          "targetY": 3.79,
          "targetZ": 0.76,
          "mode": "wide",
          "yaw": 164,
          "pitch": 11,
          "span": 6.8
        },
        "actors": {
          "시우": {
            "activity": "gesture"
          },
          "트랑": {
            "activity": "listen"
          },
          "나디아": {
            "activity": "listen"
          }
        }
      },
      {
        "n": 43,
        "camera": {
          "targets": [
            "트랑",
            "시우",
            "나디아"
          ],
          "fov": 47,
          "framing": "세 사람 옆 사선 미디엄",
          "targetX": 5.25,
          "targetY": 4.54,
          "targetZ": 0.96,
          "mode": "group",
          "yaw": 148,
          "pitch": 10,
          "span": 4.3
        },
        "actors": {
          "시우": {
            "facing": 167,
            "activity": "speaking"
          },
          "트랑": {
            "facing": 117,
            "activity": "react"
          }
        }
      },
      {
        "n": 44,
        "camera": {
          "prop": "phone",
          "fov": 29,
          "framing": "휴대폰 인서트",
          "targetZ": 1.0,
          "overlay": true,
          "mode": "insert",
          "yaw": 141,
          "pitch": 42,
          "span": 0.84
        },
        "actors": {
          "트랑": {
            "facing": 112,
            "activity": "reach"
          },
          "시우": {
            "activity": "gesture"
          }
        },
        "props": {
          "phone": {
            "photoPeople": [
              "할머니",
              "할아버지"
            ],
            "points": [
              "할머니",
              "할아버지"
            ],
            "screen": "가족사진"
          }
        }
      },
      {
        "n": 45,
        "camera": {
          "targets": [
            "나디아",
            "시우"
          ],
          "fov": 47,
          "framing": "나디아·시우 투숏",
          "targetZ": 1,
          "mode": "two",
          "yaw": 163,
          "pitch": 8,
          "span": 2.54
        },
        "actors": {
          "트랑": {
            "activity": "listen"
          },
          "나디아": {
            "facing": -93,
            "activity": "speaking"
          },
          "시우": {
            "facing": -133,
            "activity": "gesture"
          }
        },
        "props": {
          "phone": {
            "photoPeople": [
              "누나"
            ],
            "points": [],
            "screen": "누나"
          }
        }
      },
      {
        "n": 46,
        "camera": {
          "targets": [
            "트랑",
            "시우",
            "나디아"
          ],
          "fov": 63,
          "framing": "운동장과 벤치 와이드",
          "targetX": 3.46,
          "targetY": 2.91,
          "targetZ": 0.94,
          "mode": "wide",
          "yaw": 147,
          "pitch": 15,
          "span": 8.56
        },
        "actors": {
          "트랑": {
            "facing": -161,
            "activity": "react"
          },
          "나디아": {
            "facing": -141,
            "activity": "react"
          },
          "시우": {
            "x": 5.03,
            "y": 4.28,
            "facing": -150,
            "pose": "standing",
            "activity": "rise"
          }
        },
        "props": {
          "football": {
            "x": 2.79,
            "y": 2.52,
            "z": 1.27,
            "visible": true,
            "arcHeight": 0.38
          },
          "phone": {
            "visible": false
          }
        }
      },
      {
        "n": 47,
        "camera": {
          "targets": [
            "시우",
            "트랑"
          ],
          "fov": 63,
          "framing": "벤치 옆 측면 미디엄 와이드",
          "targetX": 4.14,
          "targetY": 3.67,
          "targetZ": 1.19,
          "mode": "wide",
          "yaw": 119,
          "pitch": 46,
          "span": 4.25
        },
        "actors": {
          "시우": {
            "x": 4.22,
            "y": 3.62,
            "facing": -152,
            "activity": "reach"
          },
          "트랑": {
            "facing": -173,
            "activity": "react"
          },
          "나디아": {
            "activity": "listen"
          }
        },
        "props": {
          "football": {
            "x": 3.84,
            "y": 3.82,
            "z": 0.94,
            "holder": "시우",
            "arcHeight": 0.1,
            "endAt": 0.78
          }
        }
      },
      {
        "n": 48,
        "camera": {
          "targets": [
            "시우",
            "트랑"
          ],
          "fov": 47,
          "framing": "공을 쥔 시우와 벤치 투숏",
          "targetZ": 1.2,
          "mode": "two",
          "yaw": 123,
          "pitch": 7,
          "span": 2.71
        },
        "actors": {
          "시우": {
            "facing": 18,
            "activity": "speaking"
          },
          "트랑": {
            "facing": 164,
            "activity": "reply"
          },
          "나디아": {
            "facing": -111,
            "activity": "listen"
          }
        },
        "props": {
          "football": {
            "arcHeight": 0
          }
        }
      },
      {
        "n": 49,
        "camera": {
          "targets": [
            "준영",
            "시우"
          ],
          "fov": 63,
          "framing": "운동장 쪽 미디엄 와이드",
          "targetX": 2.69,
          "targetY": 2.15,
          "targetZ": 0.95,
          "mode": "wide",
          "yaw": 140,
          "pitch": 13,
          "span": 6.76,
          "fromTargetX": 2.6,
          "fromTargetY": 1.85
        },
        "actors": {
          "준영": {
            "x": 2.96,
            "y": 3.3,
            "facing": 76,
            "visible": true,
            "activity": "run"
          },
          "시우": {
            "facing": -104,
            "activity": "react"
          },
          "트랑": {
            "facing": -145,
            "activity": "listen"
          }
        }
      },
      {
        "n": 50,
        "camera": {
          "targets": [
            "시우",
            "준영"
          ],
          "fov": 47,
          "framing": "시우·준영 손과 얼굴 투숏",
          "targetZ": 1.23,
          "mode": "two",
          "yaw": 160,
          "pitch": 6,
          "span": 2.61
        },
        "actors": {
          "준영": {
            "x": 3.08,
            "y": 3.34,
            "facing": 77,
            "activity": "reach"
          },
          "시우": {
            "facing": -108,
            "activity": "reach"
          }
        },
        "props": {
          "football": {
            "x": 3.25,
            "y": 2.96,
            "z": 0.94,
            "holder": "준영",
            "arcHeight": 0,
            "startDelay": 0.16,
            "endAt": 0.75
          }
        }
      },
      {
        "n": 51,
        "camera": {
          "targets": [
            "트랑",
            "나디아"
          ],
          "fov": 47,
          "framing": "준영 어깨 너머 트랑·나디아 투숏",
          "targetX": 5.22,
          "targetY": 4.51,
          "targetZ": 1.01,
          "mode": "two",
          "yaw": 145,
          "pitch": 12,
          "span": 3.73
        },
        "actors": {
          "준영": {
            "facing": 44,
            "activity": "speaking"
          },
          "시우": {
            "facing": -86,
            "activity": "listen"
          },
          "트랑": {
            "facing": -143,
            "activity": "reply"
          },
          "나디아": {
            "facing": -113,
            "activity": "reply"
          }
        }
      },
      {
        "n": 52,
        "camera": {
          "targets": [
            "트랑",
            "나디아",
            "시우",
            "준영"
          ],
          "fov": 47,
          "framing": "벤치 옆 네 사람 미디엄",
          "targetX": 4.47,
          "targetY": 3.96,
          "targetZ": 1.04,
          "mode": "group",
          "yaw": 138,
          "pitch": 12,
          "span": 4.89
        },
        "actors": {
          "준영": {
            "facing": 54,
            "activity": "speaking"
          },
          "시우": {
            "facing": -114,
            "activity": "speaking"
          },
          "트랑": {
            "activity": "listen"
          },
          "나디아": {
            "activity": "listen"
          }
        }
      },
      {
        "n": 53,
        "camera": {
          "targets": [
            "트랑",
            "준영"
          ],
          "fov": 47,
          "framing": "트랑·준영 사선 투숏",
          "targetZ": 1.12,
          "mode": "two",
          "yaw": 117,
          "pitch": 8,
          "span": 2.98
        },
        "actors": {
          "트랑": {
            "facing": -145,
            "activity": "speaking"
          },
          "준영": {
            "facing": 36,
            "activity": "shake"
          },
          "시우": {
            "activity": "listen"
          }
        }
      },
      {
        "n": 54,
        "camera": {
          "targets": [
            "준영"
          ],
          "fov": 47,
          "framing": "트랑·나디아 어깨 너머 준영 미디엄",
          "targetX": 3.15,
          "targetY": 3.54,
          "targetZ": 1.25,
          "mode": "ots",
          "yaw": 101,
          "pitch": 7,
          "span": 2.73
        },
        "actors": {
          "트랑": {
            "activity": "speaking"
          },
          "준영": {
            "facing": 44,
            "activity": "shake"
          },
          "나디아": {
            "activity": "speaking"
          }
        }
      },
      {
        "n": 55,
        "camera": {
          "targets": [
            "나디아",
            "트랑"
          ],
          "fov": 47,
          "framing": "나디아 중심 반응 투숏",
          "targetX": 5.29,
          "targetY": 4.54,
          "targetZ": 1.02,
          "mode": "two",
          "yaw": 148,
          "pitch": 10,
          "span": 3.52
        },
        "actors": {
          "준영": {
            "activity": "speaking"
          },
          "트랑": {
            "activity": "listen"
          },
          "나디아": {
            "facing": -118,
            "activity": "react"
          }
        }
      },
      {
        "n": 56,
        "camera": {
          "targets": [
            "트랑",
            "나디아",
            "시우",
            "준영"
          ],
          "fov": 63,
          "framing": "네 사람 미디엄 와이드",
          "targetX": 4.46,
          "targetY": 3.95,
          "targetZ": 1.02,
          "mode": "wide",
          "yaw": 139,
          "pitch": 13,
          "span": 5.42
        },
        "actors": {
          "시우": {
            "x": 3.82,
            "y": 3.36,
            "facing": -120,
            "activity": "embrace",
            "armTarget": "준영"
          },
          "준영": {
            "facing": 57,
            "activity": "react"
          },
          "트랑": {
            "facing": -148,
            "activity": "reply"
          },
          "나디아": {
            "activity": "react"
          }
        }
      }
    ]
  },
  {
    "id": "S306",
    "stage": {
      "width": 10,
      "depth": 6,
      "setting": "room",
      "time": "night",
      "sharedSet": "2-1"
    },
    "actors": {
      "트랑": {
        "x": 4.23,
        "y": 4.26,
        "facing": -91,
        "pose": "standing",
        "color": "#799cca"
      }
    },
    "props": {
      "familyFrame": {
        "label": "트랑 가족사진 액자",
        "kind": "frame",
        "type": "handheld",
        "x": 3.53,
        "y": 3.73,
        "z": 0.87,
        "width": 0.4,
        "depth": 0.065,
        "height": 0.31,
        "size": 0.52,
        "photoKey": "trang-family",
        "photoPeople": [
          "어머니",
          "아버지",
          "트랑",
          "언니",
          "남동생"
        ],
        "facing": 90
      },
      "selfiePhone": {
        "label": "셀카 녹화 휴대폰",
        "kind": "phone",
        "type": "handheld",
        "x": 3.45,
        "y": 4.22,
        "z": 0.91,
        "width": 0.135,
        "depth": 0.035,
        "height": 0.23,
        "size": 0.34,
        "screen": "off",
        "facing": 90
      }
    },
    "shots": [
      {
        "n": 57,
        "camera": {
          "targets": [
            "트랑"
          ],
          "fov": 47,
          "framing": "기숙사 책상 사선 미디엄",
          "targetX": 3.89,
          "targetY": 4.1,
          "targetZ": 1.08,
          "mode": "medium",
          "yaw": -45,
          "pitch": 12,
          "span": 3.35
        },
        "actors": {
          "트랑": {
            "y": 4.24,
            "pose": "seated",
            "activity": "sit",
            "x": 4.02,
            "facing": -91
          }
        },
        "props": {
          "selfiePhone": {
            "screen": "recording"
          }
        }
      },
      {
        "n": 58,
        "camera": {
          "targets": [
            "트랑"
          ],
          "fov": 94,
          "framing": "폰 셀카 정면 미디엄",
          "targetX": 4.02,
          "targetY": 4.15,
          "targetZ": 1.12,
          "mode": "medium",
          "yaw": -91,
          "pitch": -3,
          "span": 1.66
        },
        "actors": {
          "트랑": {
            "activity": "gesture",
            "gesture": "wave"
          }
        },
        "props": {
          "familyFrame": {
            "holder": "트랑",
            "holderHeight": 1.04,
            "hand": "left",
            "sideOffset": 0.36,
            "forwardOffset": 0.18
          },
          "selfiePhone": {
            "visible": false
          }
        }
      },
      {
        "n": 59,
        "camera": {
          "prop": "familyFrame",
          "fov": 29,
          "framing": "액자 가까이 인서트",
          "targetZ": 1.185,
          "overlay": true,
          "mode": "insert",
          "yaw": -90,
          "pitch": 2,
          "span": 1.02
        },
        "actors": {
          "트랑": {
            "activity": "gesture"
          }
        },
        "props": {
          "familyFrame": {
            "pointTarget": "아버지",
            "points": [
              "어머니",
              "아버지"
            ]
          }
        }
      },
      {
        "n": 60,
        "camera": {
          "targets": [
            "트랑"
          ],
          "fov": 94,
          "framing": "액자와 얼굴 셀카 정면",
          "targetX": 4.02,
          "targetY": 4.15,
          "targetZ": 1.12,
          "mode": "medium",
          "yaw": -91,
          "pitch": -3,
          "span": 1.66
        },
        "actors": {
          "트랑": {
            "facing": -91,
            "activity": "speaking"
          }
        },
        "props": {
          "familyFrame": {
            "pointTarget": null,
            "points": []
          }
        }
      },
      {
        "n": 61,
        "camera": {
          "targets": [
            "트랑"
          ],
          "fov": 94,
          "framing": "셀카 가까운 미디엄",
          "targetX": 4.02,
          "targetY": 4.15,
          "targetZ": 1.15,
          "mode": "close",
          "yaw": -91,
          "pitch": -3,
          "span": 1.46
        },
        "actors": {
          "트랑": {
            "activity": "gesture",
            "gesture": "heart"
          }
        }
      },
      {
        "n": 62,
        "camera": {
          "prop": "selfiePhone",
          "fov": 29,
          "framing": "정지 버튼 인서트",
          "targetZ": 1.04,
          "overlay": true,
          "mode": "insert",
          "yaw": 89,
          "pitch": 24,
          "span": 0.83
        },
        "actors": {
          "트랑": {
            "activity": "reach",
            "gesture": "tap"
          }
        },
        "props": {
          "selfiePhone": {
            "screen": "stopped",
            "pointTarget": "정지 버튼",
            "visible": true
          }
        },
        "blackout": true,
        "blackoutAt": 0.79,
        "endTitle": "Trang's Seoul Soul"
      }
    ]
  }
];

  globalThis.StudioEpisode3Previs = Object.freeze({ build });
})();
