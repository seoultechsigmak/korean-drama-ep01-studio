(() => {
    "use strict";

    const radians = (degrees) => degrees * Math.PI / 180;
    const finite = (value, fallback) => Number.isFinite(value) ? value : fallback;
    const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
    const mix = (from, to, amount) => from + (to - from) * amount;
    const smooth = (progress) => progress * progress * (3 - 2 * progress);
    const timed = (item, progress) => {
        const begin = clamp(finite(item.startDelay, 0), 0, 0.99);
        const end = clamp(finite(item.endAt, 1), begin + 0.01, 1);
        return clamp((progress - begin) / (end - begin), 0, 1);
    };

    function cameraView(camera, stage, progress, screen) {
        if (camera.path) {
            const frames=camera.path;
            const end=frames.findIndex(frame=>frame[0]>=progress);
            const i=end<0?frames.length-1:Math.max(1,end), a=frames[i-1], b=frames[i];
            const t=smooth(clamp((progress-a[0])/(b[0]-a[0]),0,1));
            const [,targetX,targetY,targetZ,yaw,pitch,distance,fov]=a.map((n,k)=>mix(n,b[k],t));
            camera={...camera,targetX,targetY,targetZ,yaw,pitch,distance,fov};
        }
        const framing = String(camera.framing || "");
        const insert = camera.mode === "insert" || /insert|인서트/i.test(framing);
        const close = /close|detail|클로즈|가까운/i.test(framing);
        const wide = /wide|full|master|전체|와이드/i.test(framing);
        const paired = /two.shot|투숏/i.test(framing);
        const yaw = radians(finite(camera.yaw, /over.the.shoulder|ots|어깨/i.test(framing) ? 16 : 0));
        const pitch = radians(clamp(finite(camera.pitch, wide ? 24 : 16), stage.directed ? -25 : 4, stage.directed ? 85 : 64));
        const yawX = Math.sin(yaw), yawY = Math.cos(yaw);
        const pitchZ = Math.sin(pitch), pitchDepth = Math.cos(pitch);
        const legacyDistance = Math.max(12, stage.width * 1.35);
        const toX = finite(camera.targetX, stage.width / 2);
        const toY = finite(camera.targetY, stage.depth / 2);
        const toZ = finite(camera.targetZ, insert ? 0.32 : close ? 1.32 : wide ? 0.68 : 1.06);
        const targetZ = mix(finite(camera.fromTargetZ, toZ), toZ, progress);
        const targetX = mix(finite(camera.fromTargetX, toX), toX, progress);
        const targetY = mix(finite(camera.fromTargetY, toY), toY, progress);
        const targetPan = camera.motion === "pan" && !stage.directed ? (progress - 0.5) * 0.68 : 0;
        const zoomMotion = camera.motion === "push" ? mix(0.94, 1.08, progress)
            : camera.motion === "pull" ? mix(1.08, 0.94, progress) : 1;
        const zoom = clamp(finite(camera.zoom, 1), 0.58, 3.2);
        const span = wide ? Math.max(stage.width * 1.05, stage.depth * 1.45) : insert ? 2.45
            : close ? 2.65 : paired ? 5.35 : 4.3;
        const baselineFov = wide ? 63 : close || insert ? 29 : 47;
        const fov = clamp(finite(camera.fov, baselineFov), stage.directed ? 12 : 22, stage.directed ? 105 : 80);
        const fovScale = Math.tan(radians(baselineFov / 2)) / Math.tan(radians(fov / 2));
        // Directed scenes use horizontal FOV and a physical dolly distance in metres.
        // Preserve the original custom animatics' calibrated, screen-relative optics.
        const tangent = 2 * Math.tan(radians(fov / 2));
        const distance = stage.directed ? Math.max(0.25, finite(camera.distance,
            finite(camera.span, span) / tangent)) : legacyDistance;
        const lens = screen.width * zoom * zoomMotion * (stage.directed ? 1 / tangent : distance / span * fovScale);
        const eye = {
            x: targetX + targetPan + yawX * pitchDepth * distance,
            y: targetY + yawY * pitchDepth * distance,
            z: targetZ + pitchZ * distance,
        };
        function project(x, y, z) {
            const dx = x - eye.x, dy = y - eye.y, dz = z - eye.z;
            const path = dx * yawX + dy * yawY;
            const rawDepth = -path * pitchDepth - dz * pitchZ;
            const depth = stage.directed ? rawDepth : Math.max(0.15, rawDepth);
            const scale = lens / Math.max(0.15, depth);
            return {
                x: screen.width / 2 + (dx * yawY - dy * yawX) * scale,
                y: screen.height * 0.5 - (dz * pitchDepth - path * pitchZ) * scale,
                scale,
                depth,
            };
        }
        return { eye, project, directed: stage.directed, screen, distance };
    }

    function polygon(ctx, points, fill, stroke) {
        if (!points.length) return;
        ctx.beginPath();
        ctx.moveTo(points[0].x, points[0].y);
        for (const point of points.slice(1)) ctx.lineTo(point.x, point.y);
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
        if (stroke) {
            ctx.strokeStyle = stroke;
            ctx.lineWidth = 0.9;
            ctx.stroke();
        }
    }

    function line(ctx, from, to, color) {
        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(to.x, to.y);
        ctx.strokeStyle = color;
        ctx.lineWidth = 0.8;
        ctx.stroke();
    }

    // Clip against the near plane before dividing by depth. A close-up may have
    // desks, walls and even another actor behind the camera.
    function clipNear(points, screen) {
        const near = 0.15;
        if (points.every(p => p.depth >= near)) return points;
        const result = [];
        let a = points[points.length - 1];
        for (const b of points) {
            if ((a.depth >= near) !== (b.depth >= near)) {
                const t = (near - a.depth) / (b.depth - a.depth);
                const edge = (key, center) => center + mix((a[key] - center) * Math.max(near, a.depth),
                    (b[key] - center) * Math.max(near, b.depth), t) / near;
                result.push({ x: edge("x", screen.width / 2), y: edge("y", screen.height / 2), depth: near });
            }
            if (b.depth >= near) result.push(b);
            a = b;
        }
        return result;
    }

    function drawStage(ctx, view, stage, screen) {
        const { width, depth } = stage;
        const { project } = view;
        const colors = {
            room: ["#e5d5c2", "#faf0de", "#d0bba2", "#b7a492", "#ded2c1"],
            "room-night": ["#293851", "#53617a", "#64758c", "#53647c", "#798ca7"],
            classroom: ["#cbd9df", "#eef3ef", "#b8c3bb", "#8b9c92", "#c8d0c7"],
            hallway: ["#d3dbe6", "#f1f3f8", "#bcc7d5", "#96a7b8", "#d3dce7"],
            campus: ["#c6dce8", "#f1f7ef", "#adc3a4", "#7e9c79", "#becbae"],
            field: ["#c8dfea", "#f1f8ed", "#a3bc92", "#7d9873", "#bdcdb4"],
        }[stage.setting] || ["#dae4ef", "#f5f8fc", "#c0cfdf", "#869eb7", "#a8b9cd"];
        const background = ctx.createLinearGradient(0, 0, 0, screen.height);
        background.addColorStop(0, colors[0]);
        background.addColorStop(1, colors[1]);
        ctx.fillStyle = background;
        ctx.fillRect(0, 0, screen.width, screen.height);

        const floor = [project(0, 0, 0), project(width, 0, 0), project(width, depth, 0), project(0, depth, 0)];
        polygon(ctx, floor, colors[2], colors[3]);
        for (let x = 1; x < width; x++) line(ctx, project(x, 0, 0), project(x, depth, 0), colors[4]);
        for (let y = 1; y < depth; y++) line(ctx, project(0, y, 0), project(width, y, 0), colors[4]);
    }

    function shadow(ctx, project, x, y, spread, opacity) {
        const points = [];
        for (let index = 0; index < 12; index++) {
            const angle = index * Math.PI / 6;
            points.push(project(x + Math.cos(angle) * spread, y + Math.sin(angle) * spread * 0.8, 0.003));
        }
        if (points.every(p => p.depth > 0.15)) polygon(ctx, points, "rgba(32, 50, 71, " + opacity + ")");
    }

    const faces = [
        { points: [0, 1, 5, 4], nx: 0, ny: -1, nz: 0, shade: 0.12 },
        { points: [1, 2, 6, 5], nx: 1, ny: 0, nz: 0, shade: 0.27 },
        { points: [2, 3, 7, 6], nx: 0, ny: 1, nz: 0, shade: 0.05 },
        { points: [3, 0, 4, 7], nx: -1, ny: 0, nz: 0, shade: 0.22 },
        { points: [4, 5, 6, 7], nx: 0, ny: 0, nz: 1, shade: -0.21 },
    ];

    function box(queue, view, x, y, bottom, width, depth, height, facing, fill) {
        const cos = Math.cos(facing), sin = Math.sin(facing);
        const vertex = (dx, dy, dz) => view.project(x + dx * cos + dy * sin, y + dy * cos - dx * sin, bottom + dz);
        const hx = width / 2, hy = depth / 2;
        const corners = [
            vertex(-hx, -hy, 0), vertex(hx, -hy, 0), vertex(hx, hy, 0), vertex(-hx, hy, 0),
            vertex(-hx, -hy, height), vertex(hx, -hy, height), vertex(hx, hy, height), vertex(-hx, hy, height),
        ];
        const ex = view.eye.x - x, ey = view.eye.y - y, ez = view.eye.z - bottom - height / 2;
        for (const face of faces) {
            const normalX = face.nx * cos + face.ny * sin;
            const normalY = face.ny * cos - face.nx * sin;
            if (normalX * ex + normalY * ey + face.nz * ez <= 0) continue;
            const points = face.points.map((index) => corners[index]);
            if (view.directed && (points.every(p => p.depth < 0.15)
                || points.every(p => p.x < 0) || points.every(p => p.x > view.screen.width)
                || points.every(p => p.y < 0) || points.every(p => p.y > view.screen.height))) continue;
            const distance = points.reduce((sum, point) => sum + point.depth, 0) / 4;
            queue.push({ points, fill, distance, shade: face.shade });
        }
    }

    // Adjacent desks, hands and small objects overlap in depth. Sorting whole
    // faces by their centres makes a table cover a hand on top of it. Draw the
    // convex faces into a shared depth buffer, interpolating reciprocal depth.
    let surface;
    function drawDepthFaces(ctx, queue, screen) {
        const width = Math.min(1600, Math.ceil(screen.width * 1.55));
        const ratio = width / screen.width, height = Math.ceil(screen.height * ratio);
        if (!surface || surface.width !== width || surface.height !== height) {
            const canvas = document.createElement("canvas");
            canvas.width = width;
            canvas.height = height;
            const painter = canvas.getContext("2d");
            const pixels = painter.createImageData(width, height);
            surface = { canvas, painter, width, height, pixels,
                depths: new Float32Array(width * height), colors: new Uint32Array(pixels.data.buffer) };
        }
        const { painter, pixels, depths, colors, canvas } = surface;
        depths.fill(0);
        colors.fill(0);
        for (const face of queue) {
            const points = clipNear(face.points, screen);
            if (points.length < 3) continue;
            let top = height, bottom = 0, left = width, right = 0;
            for (const p of points) {
                top = Math.min(top, p.y * ratio);
                bottom = Math.max(bottom, p.y * ratio);
                left = Math.min(left, p.x * ratio);
                right = Math.max(right, p.x * ratio);
            }
            if (left >= width || right <= 0 || top >= bottom) continue;
            const base = parseInt(face.fill.slice(1), 16);
            const channel = shift => Math.round(mix((base >>> shift) & 255,
                face.shade > 0 ? 18 : 255, Math.abs(face.shade)));
            const color = (255 << 24) | (channel(0) << 16) | (channel(8) << 8) | channel(16);
            const edges = [];
            let a = points[points.length - 1];
            for (const b of points) {
                if (Math.abs(a.y - b.y) > 0.00001) {
                    const from = a.y < b.y ? a : b, to = from === a ? b : a;
                    edges.push({
                        y0: from.y * ratio, y1: to.y * ratio, x: from.x * ratio, z: 1 / from.depth,
                        dx: (to.x - from.x) / (to.y - from.y),
                        dz: (1 / to.depth - 1 / from.depth) / ((to.y - from.y) * ratio),
                    });
                }
                a = b;
            }
            for (let y = Math.ceil(top - 0.5); y < bottom - 0.5; y++) {
                let x0 = Infinity, x1 = -Infinity, z0 = 0, z1 = 0;
                for (const edge of edges) {
                    if (y + 0.5 < edge.y0 || y + 0.5 >= edge.y1) continue;
                    const t = y + 0.5 - edge.y0, x = edge.x + t * edge.dx;
                    if (x < x0) { x0 = x; z0 = edge.z + t * edge.dz; }
                    if (x > x1) { x1 = x; z1 = edge.z + t * edge.dz; }
                }
                if (x1 <= x0) continue;
                const first = Math.max(0, Math.ceil(x0 - 0.5));
                const end = Math.min(width, Math.ceil(x1 - 0.5)) + y * width;
                const dz = (z1 - z0) / (x1 - x0);
                let z = z0 + (first + 0.5 - x0) * dz;
                for (let i = first + y * width; i < end; i++, z += dz) {
                    if (z <= depths[i]) continue;
                    depths[i] = z;
                    colors[i] = color;
                }
            }
        }
        painter.putImageData(pixels, 0, 0);
        ctx.drawImage(canvas, 0, 0, screen.width, screen.height);
    }

    function actorPose(actor, cut, progress) {
        const time = timed(actor, progress);
        const x = finite(actor.x, 5), y = finite(actor.y, 3);
        const startX = finite(actor.fromX, x), startY = finite(actor.fromY, y);
        const distance = Math.hypot(x - startX, y - startY);
        const activity = String(actor.activity || "");
        const walk = distance > 0.12 || /walk|run|이동|걷|뛰|입장|퇴장/i.test(activity);
        const seated = actor.pose === "seated" || actor.pose === "ground" || /sit|seated|앉/i.test(activity);
        const fromSeated = actor.fromPose ? /^(seated|ground)$/.test(actor.fromPose) : seated;
        const ground = mix(Number((actor.fromPose || actor.pose) === "ground"), Number(actor.pose === "ground"), smooth(time));
        const action = /reach|gesture|point|wave|catch|present|offer|give|embrace|speak|talk|react|손|고개|반응|말하|대사|짓/i.test(activity);
        const wave = /wave|손을 흔/i.test(activity);
        const bend = /bend|stoop|pick|숙이/i.test(activity)
            ? Math.sin(Math.PI * time) * clamp(finite(actor.bend, 0.5), 0.15, 0.67) : 0;
        const phase = time * Math.max(finite(cut.duration, 2), 0.36) * Math.PI * (walk ? 3.4 : 2.5);
        const envelope = smooth(Math.min(1,time*9,(1-time)*9));
        const gait = walk ? Math.sin(phase) * 0.16 * envelope : 0;
        const hand = action ? Math.sin(Math.PI * time) * (wave ? 0.45 + 0.12 * Math.sin(phase) : 0.19 + 0.1 * Math.sin(phase)) : 0;
        const bob = (walk ? Math.abs(Math.sin(phase)) * 0.055 : Math.sin(phase * 0.33) * 0.014) * envelope - bend;
        const move = walk ? time : smooth(time);
        const defaultFacing = walk && distance > 0.12 ? Math.atan2(x - startX, y - startY) : 0;
        const endFacing = Number.isFinite(actor.facing) ? radians(actor.facing) : defaultFacing;
        const fromFacing = Number.isFinite(actor.fromFacing) ? radians(actor.fromFacing) : endFacing;
        const turn = Math.atan2(Math.sin(endFacing - fromFacing), Math.cos(endFacing - fromFacing));
        return {
            x: mix(startX, x, move), y: mix(startY, y, move),
            facing: fromFacing + turn * smooth(Math.min(1, time * 2.2)) +
                (/shake/i.test(activity) ? Math.sin(time * 8 * Math.PI) * Math.sin(time * Math.PI) * 0.18 : 0),
            time, activity, phase, ground, gait, bob, hand, seat: mix(Number(fromSeated), Number(seated), smooth(time)),
        };
    }

    // A beam is a rectangular limb between two joints, oriented in all three axes.
    function limb(queue, view, a, b, size, fill) {
        const [dx, dy, dz] = b.map((v, i) => v - a[i]);
        const length = Math.hypot(dx, dy, dz);
        if (length < 0.001) return;
        const yaw = Math.atan2(dx, dy), sin = Math.sin(yaw), cos = Math.cos(yaw);
        const half = size / 2, radial = Math.hypot(dx, dy) / length;
        const ring = ([x, y, z]) => [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([r, f]) =>
            view.project(x + half * (r * cos - f * dz * sin / length),
                y + half * (-r * sin - f * dz * cos / length), z + half * f * radial));
        const from = ring(a), to = ring(b);
        for (let i = 0; i < 4; i++) {
            const j = (i + 1) % 4;
            queue.push({ points: [from[i], from[j], to[j], to[i]], fill, shade: [-0.12, 0.12, 0.27, 0.06][i] });
        }
        queue.push({ points: from, fill, shade: 0.15 }, { points: to, fill, shade: 0.04 });
    }

    // One active target per anatomical hand. Sustained support is distinct
    // from a short touch, and a recipient can take hold before release.
    function contactRig(cut, placed, poses, t) {
        const rigs = new Map();
        const events = cut.events || [];
        const get = id => {
            if (!rigs.has(id)) rigs.set(id, { arms: {}, feet: {}, crouch: 0 });
            return rigs.get(id);
        };
        const ramp = clamp(.44 / Math.max(1,cut.minSeconds || cut.duration), .065, .23);
        const weight = (begin,end) => smooth(clamp(1-Math.max(0, begin-t, t-end)/ramp,0,1));
        const arm = (id,hand,pose,amount,prop={},kind="hold",two=hand==="both") => {
            const actor = poses.get(id);
            if (!actor || !hand || hand==="foot") return;
            const rig = get(id);
            if (!amount) return;
            const { x,y,z } = pose;
            const { kind: shape } = prop;
            if (/^(cup|chopsticks|gimbap)$/.test(shape) && z>.92) rig.feeding=true;
            const normal = pose.facing ?? actor.facing;
            const spread = shape==="tray" ? .219 : shape==="ball" ? .126 :
                shape==="book" && (t < (prop.stateAt??.5) ? prop.fromState : prop.state)==="open" ? .215 :
                shape==="cup" ? .065 : .107;
            const height = {cup:.08, ball:.13, tray:.01, case:kind==="open" ? .11 : .025,
                book:.038, bag:prop.height||.38, door:(prop.height||2.12)*.44, bottle:.12,
                chopsticks:.016}[shape] ?? .025;
            for (const side of hand==="both" ? [-1,1] : [hand==="left"?1:-1]) {
                const previous = rig.arms[side];
                if (previous && previous.amount>amount) continue;
                const offset = two ? side*spread : shape==="chopsticks" ? -.11 :
                    shape==="gimbap" ? -.061 :
                    shape==="door" ? (prop.width||1)*.34 : shape==="cup" ? side*.065 : 0;
                const axis = two && shape==="ball" ? actor.facing : normal;
                let tx = x+Math.cos(axis)*offset, ty = y-Math.sin(axis)*offset, tz = z+height;
                if (kind==="point") {
                    const scale = Math.min(.72, .56 / Math.max(.01,Math.hypot(tx-actor.x,ty-actor.y)));
                    tx = mix(actor.x,tx,scale);
                    ty = mix(actor.y,ty,scale);
                    tz = mix(1.35-.35*actor.seat,tz,scale);
                }
                rig.arms[side] = { x:tx,y:ty,z:tz,amount,kind };
                rig.crouch = Math.max(rig.crouch, amount*clamp(.73-tz,0,.65)*(1-actor.seat));
            }
        };
        for (const {prop:p,pose} of placed) {
            const contacts = events.filter(e=>e.prop===p.id && e.hand!=="foot");
            if (!contacts.length && !p.directedGrip) continue;
            const spans = new Map();
            const mark = (id,hand,at,two=false) => {
                if (!id || !hand) return;
                if (hand==="both") {
                    mark(id,"left",at,true);
                    mark(id,"right",at,true);
                    return;
                }
                const key = id+"/"+hand;
                if (!spans.has(key)) spans.set(key,{id,hand,start:at,end:at});
                const grip = spans.get(key);
                if (two) grip.two=true;
                grip.start = Math.min(grip.start,at);
                grip.end = Math.max(grip.end,at);
            };
            mark(p.fromHolderId,p.fromHand,0);
            mark(p.holderId,p.hand,1);
            for (const e of contacts) {
                if (!/^(fall|point|entry|gesture)$/.test(e.kind)) mark(e.actor,e.hand,e.at);
                if (e.kind==="handoff") mark(e.to,e.toHand||p.hand,e.at);
            }
            for (const g of spans.values()) arm(g.id,g.hand,pose,weight(g.start,g.end),p,"hold",!!g.two);
            for (const e of contacts) {
                if (/^(point|open|close|contact)$/.test(e.kind))
                    arm(e.actor,e.hand,pose,weight(e.at,e.at),p,e.kind);
            }
        }
        const release = events.find(e=>e.hand==="foot" && e.kind==="release");
        for (const e of cut.plantedFoot && !release ? [cut.plantedFoot,...events] : events) {
            const actor = poses.get(e.actor);
            if (!actor) continue;
            if (e.hand==="foot") {
                const ball = placed.find(item=>item.prop.id===e.prop);
                if (!ball) continue;
                const rig = get(e.actor), side = e.foot==="left"?1:-1;
                const stop = e.kind==="stop" || e.kind==="release";
                const elapsed = e.kind==="release" ? Math.max(0,t-e.at) :
                    stop ? Math.max(0,e.at-t) : Math.abs(t-e.at);
                const amount = smooth(clamp(1-elapsed/(e.kind==="release" ? .19 : .084),0,1));
                if (!amount || amount < (rig.feet[side]?.amount||0)) continue;
                const at = propPose(ball.prop,poses,e.at,true);
                // Push the near side of the ball with the instep. The sole
                // lands on the crown only for the final controlled stop.
                const edge = stop ? 0 : side*((ball.prop.width||.27)/2+.075);
                rig.feet[side] = { x:at.x+edge*Math.cos(actor.facing), y:at.y-edge*Math.sin(actor.facing),
                    z:stop ? (ball.prop.height||.27) : .032,
                    lift:e.kind==="release" ? Math.sin((1-amount)*Math.PI)*.18 : 0, amount };
            } else if (!e.prop) {
                const partner = poses.get(e.to);
                if (partner) {
                    const side=e.hand==="right"?-1:1;
                    arm(e.actor,e.hand,{x:partner.x+side*.19*Math.cos(partner.facing),
                        y:partner.y-side*.19*Math.sin(partner.facing),z:1.31-partner.seat*.35+partner.bob},
                        weight(e.at<.05 ? 0 : e.at,1),{},"shoulder");
                } else {
                    const wave=e.kind==="wave", tap=e.kind==="contact", thumb=e.kind==="gesture";
                    const side=e.hand==="right"?-1:1;
                    const offset=side*(wave ? .38+.09*Math.sin(6*Math.PI*t) : thumb ? .33 : .27);
                    const forward=wave || thumb ? .24 : tap ? .66 : .88;
                    const z=tap ? 1.04 : wave ? 1.56 : thumb ? 1.3 : 1.48;
                    arm(e.actor,e.hand,{x:actor.x+Math.sin(actor.facing)*forward+Math.cos(actor.facing)*offset,
                        y:actor.y+Math.cos(actor.facing)*forward-Math.sin(actor.facing)*offset,
                        z:z-actor.seat*.35},wave ? weight(.26,.72) : weight(e.at,e.at),{},e.kind);
                }
            }
        }
        return rigs;
    }

    function directedActor(ctx, queue, view, actor, pose, target, chair, speaking, rig) {
        const { x, y, facing, gait, seat, ground, phase, time, activity } = pose;
        const color = actor.color || "#5676a8", shoes = "#354255", trousers = "#475369";
        const skin = "#eec39e", hair = "#40383d", ink = "#302b34";
        const turn = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
        const hips = chair && seat > 0.5 ? radians(finite(chair.facing, 0) + 180) : facing;
        const torso = hips + turn(hips, facing) * 0.55;
        // A cube hides both eyes at an exact profile. Open the face slightly
        // toward the lens while preserving left/right gaze and OTS backs.
        const angle = turn(facing, Math.atan2(view.eye.x - x, view.eye.y - y));
        const threeQuarter = clamp((Math.abs(angle) - 0.78) * 0.83, 0, 0.52)
            * clamp((2.16 - Math.abs(angle)) / 0.42, 0, 1);
        const look = facing + Math.sign(angle) * threeQuarter;
        const lean = !rig?.feeding && /bend|search|lookdown|reach|pick|찾|숙이/i.test(activity) ? Math.sin(time * Math.PI) : 0;
        const bob = Math.max(-0.16, pose.bob) - lean * 0.04;
        const crouch = rig?.crouch || 0;
        const hip = mix(0.84, 0.49, seat) - ground * 0.42 - crouch * .88;
        // Shift the rib cage over the hips for a long reach. The fingers
        // stay on the authored contact, and the feet remain planted.
        let dx=0,dy=0;
        for (const [side,grip] of Object.entries(rig?.arms||{})) {
            const rx=grip.x-x-Math.cos(torso)*Number(side)*.265;
            const ry=grip.y-y+Math.sin(torso)*Number(side)*.265;
            const length=Math.hypot(rx,ry,grip.z-hip-.42-bob);
            const advance=clamp(length-.70,0,.33-seat*.11)*grip.amount;
            if (advance <= Math.hypot(dx,dy)) continue;
            const factor=advance/Math.max(.001,Math.hypot(rx,ry));
            dx=rx*factor;
            dy=ry*factor;
        }
        const shoulder = hip + 0.47 + bob - (dx*dx+dy*dy)*(1-.65*seat);
        const local = (r, f, z, yaw = torso) => {
            const bend=clamp((z-hip-.06)/.25,0,1);
            return [x + Math.cos(yaw) * r + Math.sin(yaw) * f + bend*dx,
                y - Math.sin(yaw) * r + Math.cos(yaw) * f + bend*dy, z];
        };
        const part = (r, f, z, w, d, h, fill, yaw = torso) =>
            box(queue, view, ...local(r, f, z, yaw), w, d, h, yaw, fill);
        shadow(ctx, view.project, x, y, 0.38, 0.18);
        for (const side of [-1, 1]) {
            const stride = gait * side;
            const lift = Math.max(0, stride * 0.35);
            const foot = mix(stride, 0.39 + ground * 0.23, seat);
            const knee = local(side * 0.113, foot * 0.62 + seat * 0.128 + crouch*.49,
                0.47 + lift - ground * 0.21 - crouch*.21, hips);
            const ankle = local(side * 0.113, foot, 0.08 + lift, hips);
            const shoe = local(side * 0.113, foot + .05, lift, hips);
            const plant = rig?.feet[side];
            if (plant) {
                for (const [i,value] of [plant.x,plant.y,plant.z].entries()) {
                    const change = (value-shoe[i])*plant.amount + (i===2 ? plant.lift : 0);
                    shoe[i]+=change;
                    ankle[i]+=change;
                    knee[i]+=change*.59;
                }
            }
            box(queue,view,...shoe,.175,.29,.105,hips,shoes);
            limb(queue, view, knee, ankle, 0.156, trousers);
            limb(queue, view, local(side * 0.113, -0.02, hip + 0.04, hips), knee, 0.178, trousers);
        }
        part(0, 0, hip, 0.435, 0.31, 0.14, trousers, hips);
        if (Math.hypot(dx,dy)>.028) {
            const base = local(0,0,hip+.06);
            const top = local(0,lean*.055,shoulder-.075);
            for(let i=0;i<5;i++){
                const f=i/4;
                box(queue,view,mix(base[0],top[0],f),mix(base[1],top[1],f),
                    mix(base[2],top[2],f),.46,.3,.138,torso,color);
            }
        } else part(0, lean * 0.055, hip + 0.08, 0.46, 0.3, shoulder - hip + 0.01, color);
        part(0, lean * 0.06 + 0.137, shoulder - 0.12, 0.113, 0.034, 0.13, "#f6eee2");
        part(0, lean * 0.085, shoulder, 0.14, 0.138, 0.12, skin);
        const aim = target && (target.x - x) * Math.cos(torso) - (target.y - y) * Math.sin(torso);
        for (const side of [-1, 1]) {
            const contact = rig?.arms[side];
            const active = contact || (target && side === (aim < 0 ? -1 : 1));
            const reach = side === 1 && !target && !rig ? pose.hand : seat * 0.018;
            const start = local(side * 0.265, lean * 0.08, shoulder - 0.05);
            const gesture = side === 1 && !target && !rig && /point|wave|gesture|reach/.test(activity) ? Math.sin(time * Math.PI) : 0;
            const lift = /wave/.test(activity) ? 0.57 - seat * 0.31 : /point|reach/.test(activity) ? 0.32 - seat * 0.18 : 0.17;
            const wrist = local(side * 0.275 + (/wave/.test(activity) ? gesture * Math.sin(phase) * 0.15 : 0),
                gait * side + 0.06 + reach + 0.31 * seat + gesture * 0.175,
                hip + 0.015 + 0.335 * seat + 0.08 * ground + reach * (gesture ? 0.32 : 0.56) + gesture * lift);
            if (contact) {
                const dest = [contact.x,contact.y,contact.z];
                for(let i=0;i<3;i++) wrist[i]=mix(wrist[i],dest[i],contact.amount);
            } else if (active) {
                const t = [target.x, target.y, target.z];
                const amount = Math.min(1, 0.87 / Math.hypot(...t.map((v, i) => v - start[i])));
                for (let i = 0; i < 3; i++) wrist[i] = mix(start[i], t[i], amount);
            }
            const elbow = start.map((v, i) => mix(v, wrist[i], 0.5));
            const extension = Math.hypot(...wrist.map((v,i)=>v-start[i]));
            elbow[2] -= contact ? clamp((.84-extension)*.5,.026,.185) : (active || seat > 0.5) ? 0.14 : 0.03;
            if (contact?.kind==="wave" || contact?.kind==="gesture") {
                elbow[0]+=Math.cos(torso)*side*.112*contact.amount;
                elbow[1]-=Math.sin(torso)*side*.112*contact.amount;
                elbow[2]-=.106*contact.amount;
            }
            if (contact?.kind==="shoulder") {
                elbow[0]-=Math.sin(torso)*.15*contact.amount;
                elbow[1]-=Math.cos(torso)*.15*contact.amount;
                elbow[2]+= .24*contact.amount;
            }
            if (active && target?.overhead) {
                elbow[0] += Math.cos(torso) * side * 0.22;
                elbow[1] -= Math.sin(torso) * side * 0.22;
            }
            limb(queue, view, start, elbow, 0.136, color);
            limb(queue, view, elbow, wrist, 0.112, color);
            box(queue, view, wrist[0], wrist[1], wrist[2] - 0.055, 0.106, 0.116, 0.11, torso, skin);
            if (contact?.kind==="gesture" || contact?.kind==="wave")
                box(queue,view,wrist[0],wrist[1],wrist[2]+.035,contact.kind==="wave"?.092:.049,.05,.105,torso,skin);
            if(contact?.kind==="point") {
                const length=Math.max(.01,Math.hypot(wrist[0]-start[0],wrist[1]-start[1]));
                limb(queue,view,wrist,[wrist[0]+.14*(wrist[0]-start[0])/length,
                    wrist[1]+.14*(wrist[1]-start[1])/length,wrist[2]],.037,skin);
            }
        }
        const nod = /nod|react|끄덕/.test(activity) ? 0.025 * Math.sin(time * Math.PI * 2) : 0;
        const eyeZ = shoulder + .231 + nod;
        const head = (r, f, z, w, d, h, fill) => part(r, f + lean * 0.13, eyeZ + z, w, d, h, fill, look);
        head(0, 0, -0.148, 0.295, 0.277, 0.266, skin);
        head(0, -0.016, 0.093, 0.323, 0.313, 0.084, hair);
        head(0, -0.129, -0.098, 0.32, 0.067, 0.21, hair);
        const blink = Math.cos(phase * 0.25 + x + y) > 0.996;
        for (const s of [-1, 1]) {
            head(s * 0.141, -0.042, 0.003, 0.047, 0.177, 0.11, hair);
            head(s * 0.151, 0.012, -0.056, 0.026, 0.066, 0.073, skin);
            const wink = s === 1 && /wink/.test(activity) && time > 0.32 && time < 0.67;
            head(s * 0.065 - Math.sign(angle) * threeQuarter * 0.022, 0.141, -0.013, 0.023, 0.01,
                blink || wink ? 0.006 : 0.032, ink);
            head(s * 0.065, 0.141, 0.043, 0.053, 0.01, 0.01, hair);
        }
        head(0, 0.151, -0.048, 0.028, 0.031, 0.039, "#e0ab89");
        head(0, 0.141, -0.094, 0.065, 0.012, speaking ? 0.014 + Math.abs(Math.sin(phase)) * 0.029 : 0.011, "#86534a");
        if (/smile|laugh|미소|웃/.test(activity)) {
            for (const s of [-1, 1]) head(s * 0.037, 0.142, -0.086, 0.014, 0.012, 0.014, "#86534a");
        }
        return { point: view.project(x, y, eyeZ + 0.194), name: actor.name, fill: color, speaking };
    }

    function actorBlocks(ctx, queue, view, actor, pose, armTarget) {
        const { x, y, facing, gait, bob, hand, seat } = pose;
        const sin = Math.sin(facing), cos = Math.cos(facing);
        const color = typeof actor.color === "string" ? actor.color : "#5676a8";
        const trousers = "#35475c";
        const hip = mix(0.72, 0.52, seat);
        const localBox = (right, forward, z, width, depth, height, fill) => {
            box(queue, view, x + right * cos + forward * sin, y + forward * cos - right * sin,
                z, width, depth, height, facing, fill);
        };
        shadow(ctx, view.project, x, y, 0.45, 0.25);
        for (const side of [-1, 1]) {
            const stride = gait * side;
            const foot = mix(stride, 0.24, seat);
            const lift = gait * side > 0 ? Math.abs(gait) * 0.45 : 0;
            localBox(side * 0.12, foot, lift, 0.19, 0.30, 0.11, "#29394b");
            localBox(side * 0.12, foot * 0.65, 0.09 + lift, 0.19, 0.22, Math.max(0.06, hip - 0.07 + bob - lift), trousers);
        }
        localBox(0, 0, hip + bob, 0.51, 0.34, 0.51, color);
        localBox(-0.33, -gait * 0.7, hip + bob + 0.02, 0.145, 0.18, 0.46, color);
        if (armTarget) {
            const armX = x + 0.29 * cos;
            const armY = y - 0.29 * sin;
            const angle = Math.atan2(armTarget.x - armX, armTarget.y - armY);
            const length = Math.min(0.86, Math.hypot(armTarget.x - armX, armTarget.y - armY));
            box(queue, view, armX + Math.sin(angle) * length / 2, armY + Math.cos(angle) * length / 2,
                hip + 0.35 + bob, 0.14, length, 0.14, angle, color);
        } else {
            localBox(0.33, gait * 0.7 + hand, hip + bob + 0.02 + hand * 0.75, 0.145, 0.18, 0.46, color);
        }
        localBox(0, hand * 0.23, hip + 0.52 + bob, 0.29, 0.29, 0.29, color);
        return { point: view.project(x, y, hip + 0.87 + bob), name: actor.name, fill: color };
    }

    function propPose(prop, poses, progress, directed) {
        if (prop.carrier) {
            const base=prop.carrier, pose=propPose(base,poses,progress,directed);
            const dx=prop.fromX-base.fromX, dy=prop.fromY-base.fromY;
            const a=pose.facing-radians(base.fromFacing||0);
            return {x:pose.x+dx*Math.cos(a)+dy*Math.sin(a), y:pose.y+dy*Math.cos(a)-dx*Math.sin(a),
                z:pose.z+prop.fromZ-base.fromZ, facing:a+radians(prop.fromFacing||0)};
        }
        const holderPosition = (holder, hand) => {
            if (directed) {
                const head = prop.attachPoint === "head";
                const reach = head ? 0 : finite(prop.sideOffset, 0.26) * (hand === "left" ? -1 : 1);
                const forward = head ? 0 : finite(prop.forwardOffset, 0.39);
                return {
                    x: holder.x + Math.cos(holder.facing) * reach + Math.sin(holder.facing) * forward + finite(prop.offsetX, 0),
                    y: holder.y - Math.sin(holder.facing) * reach + Math.cos(holder.facing) * forward + finite(prop.offsetY, 0),
                    z: finite(prop.holderHeight, head ? mix(1.69, 1.34, holder.seat) : mix(1.17, 0.88, holder.seat))
                        + holder.bob - holder.ground * 0.42 + finite(prop.heightOffset, 0),
                    facing: holder.facing,
                };
            }
            const side = prop.attachPoint === "back" ? 0 : hand === "left" ? -1 : 1;
            const reach = 0.43 + holder.hand;
            const forward = finite(prop.forwardOffset, prop.attachPoint === "back" ? -0.29 : 0.1);
            return {
                x: holder.x + Math.cos(holder.facing) * reach * side + Math.sin(holder.facing) * forward + finite(prop.offsetX, 0),
                y: holder.y - Math.sin(holder.facing) * reach * side + Math.cos(holder.facing) * forward + finite(prop.offsetY, 0),
                z: finite(prop.holderHeight, mix(0.93, 0.7, holder.seat)) + holder.hand + finite(prop.heightOffset, 0),
                facing: holder.facing,
            };
        };
        const toX = finite(prop.x, 5), toY = finite(prop.y, 3), z = finite(prop.z, 0);
        const holder = !prop.positioned && poses.get(prop.holderId);
        const previous = !prop.positioned && poses.get(Object.hasOwn(prop, "fromHolderId") ? prop.fromHolderId : prop.holderId);
        const facing = radians(finite(prop.facing, 0));
        const start = previous ? holderPosition(previous, prop.fromHand || prop.hand)
            : { x: finite(prop.fromX, toX), y: finite(prop.fromY, toY), z: finite(prop.fromZ, z), facing: radians(finite(prop.fromFacing, finite(prop.facing, 0))) };
        const end = holder ? holderPosition(holder, prop.hand) : { x: toX, y: toY, z, facing };
        if (prop.kind==="door" && (prop.fromState==="open" || prop.state==="open")) {
            const at=finite(prop.stateAt,.5);
            const opened=mix(Number(prop.fromState==="open"),Number(prop.state==="open"),
                smooth(clamp((progress-at)/.22,0,1)));
            const yaw=facing-opened*Math.PI/2, half=(prop.width||1)*.5;
            return {x:toX+half*(Math.cos(yaw)-Math.cos(facing)),
                y:toY-half*(Math.sin(yaw)-Math.sin(facing)),z,facing:yaw};
        }
        const pickup = directed && prop.holderId && !prop.fromHolderId && start.z < .1 && end.z > .7;
        // Paths are in cut time. Held endpoints and return trips can share
        // the same world mark while having multiple distinct contacts.
        if (prop.path?.length >= 2) {
            const keys = prop.path;
            const i = keys.findIndex(row => row[0] >= progress);
            const k = i < 0 ? keys.length - 1 : Math.max(1, i);
            const a = keys[k-1], b = keys[k];
            const dt = b[0]-a[0], t = clamp((progress-a[0])/dt, 0, 1);
            const falling = a[0] >= prop.freeFallAt && b[3] < a[3];
            const f = falling || prop.kind === "ball" && b[3] === 0 && a[3] === 0 ? t : smooth(t);
            // A free fall accelerates through intermediate marks. Keep the
            // authored start and landing exactly at their scheduled times.
            const gravity = falling ? 4.905 * (dt * prop.cutSeconds) ** 2 : 0;
            const dz = Math.min(gravity, a[3]-b[3]) * t * (1-t);
            return { x: mix(a[1],b[1],f), y: mix(a[2],b[2],f), z: mix(a[3],b[3],f)-dz,
                facing: start.facing + Math.atan2(Math.sin(facing-start.facing),
                    Math.cos(facing-start.facing)) * smooth(timed(prop,progress)) };
        }
        const amount = smooth(pickup && prop.startDelay == null ? clamp((progress-.34)/.62,0,1) : timed(prop,progress));
        return {
            x: mix(start.x, end.x, amount),
            y: mix(start.y, end.y, amount),
            z: mix(start.z, end.z, amount) + 4 * finite(prop.arcHeight, 0) * amount * (1 - amount),
            facing: directed ? start.facing + Math.atan2(Math.sin(end.facing - start.facing),
                Math.cos(end.facing - start.facing)) * amount : mix(start.facing, end.facing, amount),
        };
    }

    function canopy(queue, view, x, y, z, radius, h, color) {
        const tip = view.project(x, y, z + h);
        const ring = i => view.project(x + Math.cos(i * Math.PI / 8) * radius, y + Math.sin(i * Math.PI / 8) * radius, z);
        for (let i = 0; i < 16; i++) {
            queue.push({ points: [tip, ring(i), ring(i + 1)], fill: color,
                shade: Math.sin(i * Math.PI / 8) * 0.13 + (i % 2) * 0.07 });
        }
    }

    function setPiece(part, kind, prop, width, height, view) {
        const w = prop.width, h = prop.height;
        const trim = "#e6e4dc", steel = "#627682";
        switch (kind) {
        case "board":
        case "window":
        case "mirror":
            if (kind === "mirror" && prop.type !== "fixture") return false;
            part(0, 0, 0, width, 0.09, height, trim);
            for (const side of [-1, 1]) {
                part(0, 0.049 * side, 0.045, width - 0.09, 0.014, height - 0.09,
                    kind === "board" ? "#f8f8f5" : view.night ? "#344660" : "#bad9e6");
            }
            if (kind === "board") {
                part(0, 0, 0, width + 0.04, 0.22, 0.045, steel);
                part(-0.31, 0.078, 0.046, 0.15, 0.04, 0.047, "#f9b46c");
            } else if (kind === "window") {
                part(0, 0, 0, 0.045, 0.12, height, trim);
                for (const side of [-1,1]) {
                    const sill = view.site === 'dorm' ? .12 : .25;
                    part(0, .065*side, .05, width-.12, .009, height*sill, view.night?'#1c2c44':'#a1bd9b');
                    part(0, .075*side, height*sill+.05,width-.04,.024,.022,trim);
                    if (view.site === 'cafe') for(let z=.11;z<height;z+=.115)
                        part(0,.086*side,z,width-.06,.013,.026,'#9da6a4');
                }
                if (view.site !== 'dorm') part(0, 0, height * 0.65, width, 0.16, 0.045, trim);
                part(0,0,0,.049,.18,height,trim);
                if (width>2.4) for (const side of [-1,1]) part(side*width*.25,0,0,.037,.18,height,trim);
            }
            break;
        case "glass-entry":
            part(0,0,0,width,.12,height,view.night?'#345561':'#4b7d87');
            for (const s of [-1,1]) {
                for(let i=-2;i<=2;i++)part(i*width*.245,s*.077,0,.055,.034,height,'#a7b7b7');
                for(const z of [.12,.88,height-.48,height-.09])part(0,s*.078,z,width,.034,.046,'#c1caca');
                for(let i of [-1,1])part(i*.12,s*.115,.93,.037,.072,.55,'#e5e6d8');
            }
            break;
        case "lectern":
            part(0,0,0,width*.86,prop.depth||.52,h||1.08,"#bb885e");
            part(0,0,h||1.08,width+.08,.67,.065,"#704838");
            break;
        case "door":
            part(0, 0, 0, width, 0.1, height, "#af9476");
            for (const s of [-1, 1]) {
                part(s * width * 0.48, 0, 0, 0.07, 0.18, height, "#836a59");
                part(0, 0.056 * s, height * 0.54, width * 0.72, 0.024, height * 0.34, "#b2c7ce");
            }
            part(0, 0, height - 0.055, width, 0.18, 0.08, "#836a59");
            part(width * 0.34, 0, height * 0.44, 0.11, 0.26, 0.045, steel);
            break;
        case "shelf":
            for (const s of [-1, 1]) part(s * (w || 1.8) * 0.5, 0, 0, 0.065, 0.48, h || 2, prop.color || steel);
            for (let i = 0; i < 5; i++) {
                const z = i * (h || 2) / 5;
                part(0, 0, z, w || 1.8, 0.45, 0.06, prop.color || trim);
                for (let n = -3; n <= 3; n++) {
                    part(n * (w || 1.8) / 7.2, 0, z + 0.06, (w || 1.8) / 8.1, 0.28,
                        0.18 + ((n + i + 3) % 3) * 0.034, ["#b85b49", "#b0b77d", "#e9b974", "#7da6ba"][(n + i + 3) % 4]);
                }
            }
            break;
        case "counter":
            part(0, 0, 0, w || 2.5, prop.depth || 0.76, h || 0.9, prop.color || "#a88b74");
            part(0, 0, h || 0.9, (w || 2.5) + 0.09, (prop.depth || 0.76) + 0.09, 0.064, trim);
            break;
        default: return false;
        }
        return true;
    }

    function handheld(part, kind, prop, progress) {
        const white = "#f6f3e7", dark = "#304051", brass = "#d9a04c";
        const color = (fallback) => prop.color || fallback;
        const state = progress < finite(prop.stateAt, 0.5) ? prop.fromState : prop.state;
        switch (kind) {
        case "frame":
        case "family-frame":
        case "photo":
        case "magazine": {
            const w=prop.width||.31,h=prop.height||(kind==='magazine'?.39:.24);
            part(0,0,0,w,.045,h,kind==='magazine'?'#637997':'#976a49');
            for(const s of [-1,1]){
                part(0,.024*s,.02,w-.036,.008,h-.04,'#f9e9c9');
                for(const i of [-1,0,1]){
                    part(i*w*.26,.032*s,.038,w*.21,.009,h*.31,['#8caacf','#799270','#cd835e'][1+i]);
                    part(i*w*.26,.032*s,h*.46,w*.15,.009,h*.18,'#d8a27a');
                }
            }
            break;
        }
        case "guitar":
            part(0,0,-.27,.39,.13,.36,"#a46a36");
            part(0,0,.08,.28,.13,.16,"#b68043");
            part(0,0,.2,.068,.061,.55,"#6a4832");
            part(0,0,.74,.092,.074,.11,"#7a513d");
            for (const s of [-1,1]) {
                part(0,s*.067,.015,.105,.013,.104,"#382e29");
                part(0,s*.079,-.14,.114,.013,.028,"#48302b");
            }
            break;
        case "pencil":
        case "pen":
            part(0, 0, 0, 0.255, 0.024, 0.024, color(kind === "pencil" ? "#edaf32" : "#2652a7"));
            part(0.126, 0, 0, 0.045, 0.026, 0.026, kind === "pencil" ? "#d56d69" : dark);
            part(0.096, 0, 0, 0.016, 0.028, 0.028, white);
            if (state !== "broken") {
                part(-0.136, 0, 0.003, 0.025, 0.018, 0.018, "#e6bf8b");
                part(-0.153, 0, 0.006, 0.015, 0.012, 0.012, dark);
            } else part(-0.175, 0.032, 0.002, 0.026, 0.015, 0.015, dark);
            break;
        case "glasses":
            for (const s of [-1, 1]) {
                part(s*.065,0,0,.108,.054,.01,"#a9c6cc");
                part(s*.065,-.026,.008,.114,.011,.011,dark);
                part(s*.119,.031,0,.012,.111,.014,dark);
            }
            part(0,0,0,.034,.018,.014,dark);
            break;
        case "case":
            part(0, 0, 0, 0.335, 0.143, 0.071, color("#5982aa"));
            part(0, 0, 0.071, 0.305, 0.119, 0.008, dark);
            part(0, -0.065, 0.07, 0.338, 0.019, 0.028, "#81afc4");
            if (/열림|open/.test(state)) {
                part(0, -0.07, 0.08, 0.324, 0.015, 0.093, color("#81afc4"));
                part(0, -0.061, 0.091, 0.283, 0.01, 0.06, "#adc8d3");
            } else {
                part(0, 0, 0.08, 0.324, 0.119, 0.012, color("#81afc4"));
                part(0.1, 0, 0.09, 0.047, 0.023, 0.01, brass);
            }
            break;
        case "eraser":
        case "tissue":
        case "wallet":
        case "sponge":
            if (kind === "eraser") {
                part(0, 0, 0, 0.126, 0.064, 0.046, white);
                part(0.014, 0, 0, 0.08, 0.068, 0.048, color("#4470ad"));
            } else if (kind === "tissue") {
                part(0, 0, 0, 0.17, 0.085, 0.065, "#cee7e7");
                part(-0.015, 0, 0.05, 0.105, 0.036, 0.092, white);
                part(0.033, 0.022, 0.05, 0.06, 0.04, 0.056, "#fafafa");
            } else if (kind === "wallet") {
                part(0, 0, 0, 0.206, 0.122, 0.051, color("#6b413b"));
                part(-0.057, 0, 0.051, 0.028, 0.126, 0.012, brass);
            } else part(0, 0, 0, 0.126, 0.087, 0.061, color("#f2c696"));
            break;
        case "watch":
            part(0, 0, 0, 0.266, 0.053, 0.018, color("#6c5245"));
            part(0, 0, 0.01, 0.102, 0.102, 0.029, brass);
            part(0, 0, 0.039, 0.088, 0.088, 0.004, white);
            part(0, 0.016, 0.043, 0.006, 0.035, 0.004, dark);
            part(0.012, 0, 0.043, 0.025, 0.006, 0.004, dark);
            break;
        case "laptop":
        case "book":
        case "notebook":
            if (kind === "laptop") {
                part(0, 0, 0, 0.442, 0.312, 0.04, "#6e7d8a");
                part(0, 0, 0.04, 0.441, 0.311, 0.016, color("#a3afba"));
                part(0.107, 0.091, 0.056, 0.158, 0.054, 0.004, white);
            } else {
                const cover = color(kind === "book" ? "#39897c" : "#cc7253");
                if (prop.displayCover && (prop.fromHolderId || prop.holderId)) {
                    const held=prop.container ? 1 :
                        mix(Number(!!prop.fromHolderId),Number(!!prop.holderId),smooth(timed(prop,progress)));
                    // Turn the cover towards the viewer as it rises from
                    // the lap. Pivot around the book's horizontal centre.
                    const angle=held*Math.PI/2, c=Math.cos(angle), s=Math.sin(angle);
                    const incline=(along,above)=>[along*c+above*s,.033+above*c-along*s];
                    for(let i=0;i<13;i++) {
                        const [d,h]=incline(i*.025-.15,0);
                        part(0,d,h-.025,.249,.026*c+.05*s,.05*c+.026*s,white);
                        const [front,top]=incline(i*.025-.15,.032);
                        part(0,front,top-.006,.258,.027*c+.013*s,.013*c+.027*s,cover);
                        if(i>=3 && i<=5) part(0,front+.01*s,top+.009*c,.157,.026*c+.01*s,.011*c+.026*s,white);
                    }
                    break;
                }
                if (state === "open") {
                    part(0,0,0,.484,.328,.014,cover);
                    for (const s of [-1,1]) {
                        part(s*.119,0,.014,.229,.317,.036,white);
                        for (let i=0; i<5; i++) part(s*.12,i*.042-.102,.05,.162,.007,.003,"#8a929c");
                    }
                    break;
                }
                part(0, 0, 0, 0.247, 0.322, 0.057, white);
                part(-0.113, 0, 0, 0.029, 0.328, 0.066, cover);
                part(0, 0, 0.057, 0.254, 0.328, 0.012, cover);
                part(0.012, 0.069, 0.069, 0.151, 0.043, 0.004, white);
            }
            break;
        case "phone":
        case "smartphone":
            if (!prop.holderId && !prop.fromHolderId && prop.z < .98 && !prop.screen && !prop.upright) {
                part(0,0,0,.15,.253,.022,dark);
                part(0,0,.022,.132,.224,.004,'#5f7989');
                break;
            }
            if (!prop.holderId && !prop.fromHolderId && prop.z>1 && prop.z<1.17) {
                part(0,0,-.17,.031,.031,.2,dark);
                part(0,0,-.17,.185,.147,.02,dark);
            }
            // Upright phone and dressing mirror share a thin frame.
        case "mirror":
            part(0, 0, 0, 0.153, 0.035, 0.252, color(kind === "mirror" ? "#d8999d" : dark));
            part(0, 0.018, 0.021, 0.129, 0.006, 0.214, kind === "mirror" ? "#bcdfed" : "#70aacf");
            part(-0.042, -0.018, 0.189, 0.035, 0.007, 0.035, "#8291a3");
            break;
        case "cup":
        case "bottle":
        case "lipstick": {
            const lip = kind === "lipstick", bottle = kind === "bottle";
            const w = lip ? 0.046 : 0.107, h = lip ? 0.115 : bottle ? 0.236 : 0.145;
            part(0, 0, 0, w, w, h, color(lip ? dark : bottle ? "#97cee1" : "#d49c67"));
            part(0, 0, h * 0.35, w + 0.004, w + 0.004, h * 0.38, lip ? brass : white);
            const cap = w * (lip ? 0.7 : bottle ? 0.55 : 1.1);
            part(0, 0, h, cap, cap, lip ? 0.056 : 0.036, lip ? "#c84662" : bottle ? "#4972a9" : white);
            break;
        }
        case "gimbap":
            part(0,0,0,.088,.088,.045,"#283632");
            part(0,0,.045,.074,.074,.009,white);
            part(0,0,.054,.035,.035,.007,"#dd8436");
            break;
        case "cash":
            part(0, 0, 0, 0.211, 0.101, 0.009, color("#77b782"));
            part(0, 0, 0.009, 0.073, 0.061, 0.002, "#c2dab4");
            break;
        case "shopping":
        case "bag": {
            const height = prop.height || 0.384;
            part(0, 0, 0, prop.width || 0.336, prop.depth || 0.22, height, color(kind === "bag" ? "#627491" : "#d8b685"));
            part(0, (prop.depth || 0.22) / 2, 0.056, 0.237, 0.057, 0.161, color(kind === "bag" ? "#475873" : "#eed2aa"));
            if (state === "open") part(0, 0, height, 0.293, 0.162, 0.008, "#29374c");
            else {
                for (const s of [-1, 1]) part(s * 0.091, 0, height, 0.022, 0.032, 0.085, dark);
                part(0, 0, height + 0.085, 0.203, 0.032, 0.022, dark);
            }
            break;
        }
        case "pizza":
        case "meal":
        case "tray":
            part(0, 0, 0, 0.466, 0.334, 0.026, color("#938473"));
            for (const s of [-1, 1]) {
                part(s * 0.103, 0, 0.026, 0.191, 0.236, 0.045, white);
                part(s * 0.103, 0, 0.071, 0.158, 0.196, 0.022, s === 1 ? brass : "#c66443");
            }
            break;
        case "spoon":
        case "chopsticks":
            part(0, -0.023, 0, 0.275, 0.016, 0.016, "#8f9fa4");
            if (kind === "spoon") part(-0.114, -0.023, 0, 0.069, 0.061, 0.021, "#9daeb3");
            else {
                part(0, 0.023, 0, 0.275, 0.016, 0.016, "#8f9fa4");
                if (state === "loaded") part(.126,0,-.019,.066,.062,.057,"#de5731");
            }
            break;
        case "motorcycle":
        case "scooter":
            for (const s of [-1, 1]) {
                part(s * 0.59, 0, 0, 0.405, 0.19, 0.403, dark);
                part(s * 0.59, 0, 0.089, 0.225, 0.215, 0.225, "#bac5c7");
            }
            part(0, 0, 0.355, 1.35, 0.334, 0.169, color("#b74d40"));
            part(-0.365, 0, 0.51, 0.665, 0.391, 0.241, dark);
            part(-0.62, 0, 0.752, 0.51, 0.454, 0.445, "#db994b");
            part(0.49, 0, 0.51, 0.259, 0.32, 0.532, color("#b74d40"));
            part(0.439, 0, 1.04, 0.069, 0.689, 0.069, dark);
            break;
        default: return false;
        }
        return true;
    }

    function propBlock(ctx, queue, view, prop, pose, progress) {
        const { x, y, z, facing } = pose;
        const fixture = prop.type === "fixture";
        const kind = String(prop.kind || "").toLowerCase();
        const defaults = {
            bench: [2.8, 0.68, 0.51, "#8d7051"], desk: [1.65, 0.85, 0.78, "#9e7954"],
            table: [3.28, 1.18, 0.78, "#ac8865"], chair: [0.55, 0.52, 0.72, "#6b7985"],
            bed: [1.32, 2.15, 0.55, "#8b9cba"], door: [1.02, 0.14, 2.25, "#927d68"],
            window: [1.8, 0.1, 1.05, "#91b3c2"], board: [2.9, 0.12, 1.38, "#466354"],
            frame: [0.31, 0.11, 0.24, "#896244"], photo: [0.31, 0.09, 0.23, "#896244"],
            "family-frame": [0.31, 0.11, 0.24, "#896244"],
            phone: [0.15, 0.06, 0.29, "#324050"], smartphone: [0.15, 0.06, 0.29, "#324050"],
            parcel: [0.4, 0.33, 0.27, "#ab845c"], package: [0.4, 0.33, 0.27, "#ab845c"],
            magazine: [0.3, 0.1, 0.38, "#779abc"], bag: [0.32, 0.28, 0.43, "#676382"],
            ball: [0.27, 0.27, 0.27, "#eee8d9"],
        }[kind] || (fixture ? [0.92, 0.92, 0.58, "#778c9e"] : [0.28, 0.28, 0.2, "#d19a40"]);
        const width = clamp(finite(prop.width, finite(prop.size, defaults[0])), 0.035, 10);
        const depth = clamp(finite(prop.depth, finite(prop.size, defaults[1])), 0.035, 10);
        const height = clamp(finite(prop.height, defaults[2]), 0.04, 3);
        const chairs = {dorm:'#354050',classroom:'#304764',cafe:'#bf956c',canteen:'#f5f2ed',library:'#8ba6a3'};
        const wood = {dorm:'#daba8e',classroom:'#d5af7b',cafe:'#dfbe88',canteen:'#ead1aa',library:'#e6e4de'};
        const color = prop.color || (kind==='chair' ? chairs[view.site] :
            /^(desk|table)$/.test(kind) ? wood[view.site] : null) || defaults[3];
        if (!view.directed || (z < 0.12 && kind !== 'panel')) shadow(ctx, view.project, x, y, Math.min(1.15, width * 0.62), 0.15);
        const part = (right, forward, bottom, w, d, h, fill = color) => {
            box(queue, view, x + right * Math.cos(facing) + forward * Math.sin(facing),
                y + forward * Math.cos(facing) - right * Math.sin(facing), z + bottom, w, d, h, facing, fill);
        };
        if (view.directed) {
            if (setPiece(part, kind, prop, width, height, view) || handheld(part, kind, prop, progress)) return;
            if (kind === "umbrella") {
                const isOpen = state => Number(/^(open|열림|펼침)$/i.test(state));
                const open = mix(isOpen(prop.fromState), isOpen(prop.state), smooth(clamp((progress - 0.14) * 2, 0, 1)));
                const top = mix(0.68, 1.08, open);
                part(0, 0, 0, 0.034, 0.034, top, "#3e5163");
                part(0, 0, -0.05, 0.062, 0.062, 0.153, "#7e614b");
                canopy(queue, view, x, y, z + mix(0.12, 0.77, open), mix(0.11, finite(prop.radius, 1.05), open),
                    mix(0.54, 0.27, open), prop.color || "#4388b6");
                return;
            }
            if (kind === "hat") {
                canopy(queue, view, x, y, z, 0.41, 0.28, prop.color || "#dfb578");
                return;
            }
        }
        if (kind === 'bench' && view.site==='field') {
            // Fixed green dugout on the track side. Open sightlines from the pitch.
            const span=5.64;
            part(0,0,.23,span,.12,.091,'#485458');
            for (let i=-5;i<=5;i++) {
                part(i*.51,0,.43,.483,.51,.12,'#d58135');
                part(i*.51,.255,.53,.483,.072,.34,'#c16d32');
            }
            for(let x of [-2.78,-1.39,0,1.39,2.78]) {
                part(x,.27,0,.052,.065,.48,'#586562');
                if(view.eye.y < y+.42)
                    part(x,.59,0,.044,.054,2.31,'#617574');
                part(x,-.04,2.29,.046,1.39,.052,'#526967');
            }
            part(0,-.04,2.35,span,1.42,.048,'#479781');
            part(0,-.74,2.26,span,.052,.1,'#445e55');
            if(view.eye.y < y+.42) {
                part(0,.65,.27,span,.06,2.07,'#66ad9a');
                part(0,.59,1.65,span,.055,.042,'#577b73');
            }
            return;
        }
        if (/^(?:bench|table|desk|chair)$/.test(kind)) {
            const seat = kind === "chair" ? height * 0.61 : height;
            const legs = view.site === 'canteen' ? '#ded7cd' : view.site === 'cafe' ? '#967551' : '#515860';
            for (const side of [-1, 1]) {
                part(side * width * 0.38, -depth * 0.31, 0, .062, .062, seat, legs);
                part(side * width * 0.38, depth * 0.31, 0, .062, .062, seat, legs);
            }
            part(0, 0, seat, width, depth, 0.09);
            if (kind === "chair" || kind === "bench") {
                for(const s of [-1,1]) part(s*width*.39,depth*.37,seat+.08,.036,.042,.32,legs);
                part(0,depth*.37,seat+.18,width,.072,kind==='chair'?.27:.19);
            } else {
                part(0,0,seat-.064,width*.95,depth*.94,.064,view.site==='classroom'?'#553a2c':legs);
            }
        } else if (kind === "bed") {
            part(0, 0, 0, width, depth, height * 0.51, "#7f705f");
            part(0, 0, height * 0.51, width, depth, height * 0.49);
            part(0, depth * 0.31, height, width * 0.72, depth * 0.22, 0.12, "#e5e5db");
            part(0, -depth*.21,height,width+.016,depth*.56,.054,"#98afca");
            part(0, depth*.08,height,width+.016,.13,.075,"#b5c9dd");
        } else if (/^(?:parcel|package)$/.test(kind) &&
            (progress < finite(prop.stateAt, 0.5) ? prop.fromState : prop.state) === "열림") {
            part(0, 0, 0, width, depth, height * 0.56, "#846748");
            for (const side of [-1, 1]) {
                part(side * width * 0.47, 0, height * 0.47, width * 0.14, depth, height * 0.43);
            }
            part(0, depth * 0.5, height * 0.48, width * 0.9, 0.055, height * 0.54);
        } else if (kind === "ball") {
            const center = view.project(x, y, z + height * 0.5);
            if (center.depth < 0.15) return;
            const circle = (radius, points) => Array.from({ length: points }, (_, index) => {
                const angle = index * Math.PI * 2 / points;
                return { x: center.x + Math.cos(angle) * radius, y: center.y + Math.sin(angle) * radius,
                    depth: center.depth - (points === 5 ? 0.006 : 0) };
            });
            const radius = center.scale * width / 2;
            queue.push({ points: circle(radius, 20), fill: color, distance: center.depth, shade: -0.09 });
            queue.push({ points: circle(radius * 0.39, 5), fill: "#464b54", distance: center.depth - 0.005, shade: 0.08 });
        } else {
            part(0, 0, 0, width, depth, height);
        }
    }

    function drawInsert(ctx, prop, pose, view, screen, progress) {
        const kind = String(prop.kind || "").toLowerCase();
        const isPhone = /phone/.test(kind);
        const isFrame = /frame|photo/.test(kind);
        if (!(isPhone || isFrame || /^(?:board|parcel|package|magazine)$/.test(kind))) return;
        const state = progress < finite(prop.stateAt, 0.5) && prop.fromScreen !== undefined ? prop.fromScreen : prop.screen;
        const screenText = { off: "화면 꺼짐", recording: "셀카 녹화 · 정지", stopped: "정지" }[state] || state;
        const text = Array.isArray(screenText) ? screenText : screenText ? [screenText] : [];
        const point = view.project(pose.x, pose.y, pose.z + finite(prop.height, 0.23) / 2);
        const width = Math.min(screen.width * (isPhone ? 0.24 : /parcel|package/.test(kind) ? 0.34 : 0.59), 560);
        const height = width * (isPhone ? 1.27 : 0.54);
        const left = clamp(point.x - width / 2, 10, screen.width - width - 10);
        const top = clamp(point.y - height / 2, 8, screen.height - height - 8);
        ctx.fillStyle = isPhone ? "#243243" : kind === "board" ? "#757778" : "#8d7259";
        ctx.fillRect(left, top, width, height);
        ctx.fillStyle = kind === "board" ? "#faf9f5" : isPhone ? "#e8edf2" : "#ebe1ce";
        ctx.fillRect(left + width * 0.035, top + height * 0.055, width * 0.93, height * 0.89);
        const center = left + width / 2;
        const print = (value, y, size) => {
            ctx.fillStyle = "#283145";
            ctx.font = "650 " + Math.round(size) + "px Studio, sans-serif";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(String(value), center, y, width * 0.84);
        };
        if (kind === "board") {
            print(prop.title || prop.label, top + height * 0.22, Math.max(12, width * 0.053));
            const rows = Array.isArray(prop.rows) ? prop.rows : text;
            rows.slice(0, 4).forEach((row, i) => print(Array.isArray(row) ? row.join("  ·  ") : row,
                top + height * (0.43 + i * 0.13), Math.max(10, width * 0.039)));
            return;
        }
        if (!isPhone && !isFrame && kind !== "magazine") {
            print(text[0] || prop.label, top + height * 0.53, Math.max(12, width * 0.1));
            return;
        }
        if (text.length === 1 && /정지|시간|시계|셀카|녹화/.test(String(text[0]))) {
            print(text[0], top + height * 0.53, Math.max(12, width * 0.09));
            return;
        }
        const people = Array.isArray(prop.photoPeople) ? prop.photoPeople : text.length ? text : [prop.label];
        const count = Math.max(1, Math.min(people.length, 5));
        const sequence = Array.isArray(prop.points) && prop.points.length ? prop.points : [prop.pointTarget];
        const chosen = sequence[Math.min(sequence.length - 1, Math.floor(progress * sequence.length))];
        const zoom = chosen ? clamp(finite(prop.screenZoom, 1), 1, 1.8) : 1;
        const focus = Math.max(0, people.indexOf(chosen));
        const tile = Math.min(width * 0.72 / count, height * 0.34);
        const colors = ["#a57559", "#6c8f8b", "#987c9f", "#7787a6", "#ada56e"];
        ctx.save();
        ctx.beginPath();
        ctx.rect(left + width * 0.035, top + height * 0.055, width * 0.93, height * 0.89);
        ctx.clip();
        for (let i = 0; i < count; i++) {
            const x = center + (i - mix((count - 1) / 2, focus, (zoom - 1) / 0.8)) * tile * 1.17 * zoom;
            const y = top + height * 0.42;
            const seed = [...String((prop.photoKey || prop.label) + people[i])].reduce((sum, letter) => sum + letter.codePointAt(0), 0);
            ctx.fillStyle = colors[seed % colors.length];
            ctx.beginPath();
            ctx.arc(x, y, tile * 0.29 * zoom, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillRect(x - tile * 0.31 * zoom, y + tile * 0.29 * zoom, tile * 0.62 * zoom, tile * 0.5 * zoom);
            if (chosen && people[i] === chosen) {
                ctx.strokeStyle = "#a84c2a";
                ctx.lineWidth = 2.5;
                ctx.strokeRect(x - tile * 0.45 * zoom, y - tile * 0.39 * zoom, tile * 0.9 * zoom, tile * 1.18 * zoom);
            }
        }
        ctx.restore();
        if (chosen || text[0]) print(chosen || text.join(" · "), top + height * 0.83, Math.max(9, width * 0.058));
    }

    function drawLabels(ctx, labels, screen, directed = false) {
        const height = directed ? clamp(screen.width / 39, screen.width < 370 ? 11 : 15, 25) : clamp(screen.width / 57, 13, 19);
        ctx.font = "600 " + Math.round(height * 0.75) + "px Studio, Pretendard, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const occupied = [];
        for (const { point, name, fill, speaking } of labels) {
            if (!name || point.x < 0 || point.x > screen.width || point.y < 0 || point.y > screen.height) continue;
            const width = Math.min(screen.width * (directed ? 0.38 : 0.24), ctx.measureText(name).width + 18);
            const left = clamp(point.x - width / 2, 3, screen.width - width - 3);
            let top = Math.max(3, point.y - height - 3);
            for (const other of occupied) {
                if (left < other.right && left + width > other.left && top < other.top + height && top + height > other.top) {
                    top = Math.max(3, other.top - height - 2);
                }
            }
            if (directed && occupied.some(other => left < other.right && left + width > other.left &&
                top < other.top + height && top + height > other.top)) continue;
            occupied.push({ left, right: left + width, top });
            if (directed) {
                ctx.fillStyle = speaking ? "#173546" : "#213341de";
                ctx.beginPath();
                if (ctx.roundRect) ctx.roundRect(left, top, width, height, 5);
                else ctx.rect(left, top, width, height);
                ctx.fill();
                ctx.fillStyle = speaking ? "#ffc96f" : fill;
                ctx.fillRect(left + 4, top + 3, 3, height - 6);
                ctx.fillStyle = "#fff";
                ctx.fillText(name, left + width / 2 + 2, top + height / 2 + 0.5, width - 12);
                continue;
            }
            ctx.fillStyle = "#1c3044";
            ctx.fillRect(left, top, width, height);
            ctx.fillStyle = fill;
            ctx.fillRect(left, top, 3, height);
            ctx.fillStyle = "#ffffff";
            ctx.fillText(name, left + width / 2 + 1, top + height / 2 + 0.5, width - 8);
        }
    }

    function visibleAt(item, progress) {
        const end = item.visible !== false;
        const start = typeof item.fromVisible === "boolean" ? item.fromVisible : end;
        if (start === end) return end;
        if (start) return progress < 1 && progress <= finite(item.endAt,1);
        return item.startDelay == null ? progress > 0 : progress >= item.startDelay;
    }

    function rain(ctx, screen, seconds) {
        ctx.strokeStyle = "rgba(249,253,255,0.58)";
        ctx.lineWidth = Math.max(0.7, screen.width / 810);
        ctx.beginPath();
        for (let i = 1; i <= 108; i++) {
            const x = ((i * 0.618034 + seconds * 0.08) % 1) * screen.width;
            const y = ((i * i * 0.39721 + seconds * (0.9 + (i % 7) / 19)) % 1) * screen.height;
            const size = screen.height * (0.014 + 0.004 * (i % 6));
            ctx.moveTo(x, y);
            ctx.lineTo(x - size * 0.19, y + size);
        }
        ctx.stroke();
    }

    function directedFrame(ctx, cut, stage, view, screen, poses, placed, insert, progress) {
        const { camera } = cut;
        const targets = new Set(camera.subjectIds);
        const eyePoint = actor => {
            const p = poses.get(actor.id);
            return view.project(p.x, p.y, 1.54 - 0.35 * p.seat - 0.42 * p.ground + p.bob);
        };
        const queue = [], labels = [];
        const rainOn = cut.rain ?? (stage.setting === "rain" || stage.rain);
        const hands = new Map();
        // Reach towards a hidden object's known position before it clears
        // its container, and withdraw empty hands after it is put away.
        const concealed = (cut.props || []).filter(p =>
            !visibleAt(p,progress) && cut.events?.some(e=>e.prop===p.id));
        const targetsForArms = placed.concat(concealed.map(prop =>
            ({prop,pose:propPose(prop,poses,progress,true)})));
        const rigs = contactRig(cut,targetsForArms,poses,progress);
        const chairs = placed.filter(({ prop }) => prop.kind === "chair");
        view.site = stage.site;
        view.night = stage.setting === "room-night";
        window.StudioLocations.draw(ctx, view, { ...stage, rain: rainOn }, screen, polygon, clipNear);
        for (const { prop, pose } of placed) {
            if (camera.device && prop.label===camera.device) continue;
            const point = view.project(pose.x, pose.y, pose.z);
            // Cut away the near wall so the camera can face in either direction.
            if (!(prop.kind==="door" && prop.stateAt!=null) &&
                (prop.cutaway || /^(board|door|glass-entry|window|shelf|mirror)$/.test(prop.kind)) &&
                !targets.has(prop.id) && point.depth < view.distance - 0.38) {
                // Remove only a wall between the lens and its subject. Side
                // panels must stay in the shot while the camera pans.
                const extent = Math.abs(Math.cos(pose.facing)) * (prop.width || 1) +
                    Math.abs(Math.sin(pose.facing)) * (prop.depth || .12);
                const across = Math.abs(Math.sin(pose.facing)) * (prop.width || 1) +
                    Math.abs(Math.cos(pose.facing)) * (prop.depth || .12);
                const axis = extent > across ? 'y' : 'x';
                const target = axis === 'x' ? camera.targetX : camera.targetY;
                if ((view.eye[axis] - pose[axis]) * (target - pose[axis]) < 0) continue;
            }
            if (/^(pencil|pen)$/.test(prop.kind)) {
                const grip = mix(Number(!!prop.fromHolderId), Number(!!prop.holderId), smooth(timed(prop,progress)));
                pose.facing -= Math.PI * .5 * grip;
            }
            if (prop.holderId && prop.kind === "shopping") {
                const h = poses.get(prop.holderId);
                if (h) {
                    const t = mix(Number(prop.fromState === "overhead"), Number(prop.state === "overhead"),
                        smooth(Math.min(1, progress * 2)));
                    pose.x = mix(pose.x, h.x, t);
                    pose.y = mix(pose.y, h.y, t);
                    pose.z = mix(0.35 + h.gait * 0.25, 1.82 - 0.35 * h.seat, t);
                }
            }
            if (prop.holderId && /^(lipstick|sponge|tissue)$/.test(prop.kind) &&
                /apply|applies|wipes?|lips/i.test(cut.action)) {
                const h = poses.get(prop.holderId);
                if (h) {
                    const t = Math.sin(Math.PI * progress);
                    pose.x = mix(pose.x, h.x + 0.21 * Math.sin(h.facing), t);
                    pose.y = mix(pose.y, h.y + 0.21 * Math.cos(h.facing), t);
                    pose.z = mix(pose.z, 1.37 - 0.35 * h.seat - 0.42 * h.ground, t);
                }
            }
            if (prop.type !== "fixture" && !prop.attachPoint) {
                for (const id of [prop.fromHolderId, prop.holderId]) {
                    const actor = poses.get(id);
                    if (!actor) continue;
                    const distance = Math.hypot(actor.x - pose.x, actor.y - pose.y);
                    if (distance > (prop.fromHolderId !== prop.holderId ? 1.08 : 0.84)) continue;
                    const overhead = prop.kind === "shopping" && prop.state === "overhead";
                    const z = prop.kind === "shopping" && !overhead ? pose.z + 0.45 :
                        prop.kind === "bag" ? pose.z + 0.4 : pose.z - 0.024;
                    if (!hands.has(id) || targets.has(prop.id) || prop.fromHolderId !== prop.holderId) {
                        const side = overhead ? 0.15 : 0;
                        const writing = /^(pencil|pen)$/.test(prop.kind);
                        hands.set(id, { x: pose.x + side * Math.cos(actor.facing) + (writing?.094*Math.cos(pose.facing):0),
                            y: pose.y - side * Math.sin(actor.facing) - (writing?.094*Math.sin(pose.facing):0),
                            z:writing?pose.z+.042:z, overhead });
                    }
                }
            }
            propBlock(ctx, queue, view, prop, pose, progress);
        }
        for (const actor of cut.cast || []) {
            if (!visibleAt(actor, progress)) continue;
            const pose = poses.get(actor.id), point = eyePoint(actor);
            if (point.depth < 0.24) continue;
            const selected = targets.has(actor.id);
            if (!rigs.has(actor.id) && insert && insert.prop.holderId===actor.id && !insert.prop.fromHolderId &&
                insert.prop.fromZ<.1 && insert.prop.z>.7 && pose.activity==='bend') {
                // In a floor insert, bring the wrist down before lifting the item.
                // The lens sees the reaching arm rather than the back of the actor's head.
                const p=insert.pose, grip=smooth(clamp(progress/.34,0,1));
                const start=[pose.x,pose.y,1.32-.58*Math.sin(Math.PI*progress)];
                const wrist=[p.x+.11,p.y,p.z+.096+(1-grip)*.76];
                const elbow=[(start[0]+wrist[0])*.5+.12,(start[1]+wrist[1])*.5-.12,(start[2]+wrist[2])*.5];
                const offscreen=[pose.x,pose.y-.77,2.04];
                limb(queue,view,offscreen,start,.155,actor.color);
                limb(queue,view,start,elbow,.13,actor.color);
                limb(queue,view,elbow,wrist,.106,actor.color);
                box(queue,view,wrist[0],wrist[1],wrist[2]-.053,.105,.11,.11,pose.facing,'#eec39e');
                continue;
            }
            if (!selected) {
                if (point.depth < .42) continue;
                if (insert && !rigs.has(actor.id) && Math.hypot(pose.x - insert.pose.x, pose.y - insert.pose.y) > 0.98) continue;
                // People crossing a sight line stay in the depth buffer. The
                // camera plan handles foreground clearance, never a visibility toggle.
                if (insert && !rigs.has(actor.id) && !hands.has(actor.id) && point.depth < view.distance - 0.1 &&
                    Math.abs(point.x - screen.width / 2) < point.scale * 0.27) continue;
            }
            const chair = pose.seat > 0 && !pose.ground ? chairs.find(({ pose: c }) =>
                Math.hypot(pose.x - c.x, pose.y - c.y) < 0.36)?.prop : null;
            const speaking = (cut.dialogue || []).some(line => line.speaker === actor.name && !line.offScreen);
            let hand = hands.get(actor.id);
            const partner = poses.get(actor.armTarget);
            if (!hand && partner) hand = {x:partner.x, y:partner.y, z:1.37-partner.seat*.35};
            if (/reach|point/.test(pose.activity)) {
                const target = insert || (!hand && placed.find(({ prop, pose: p }) =>
                    ((prop.kind === "board" && /writ|board|판서/.test(cut.action)) ||
                    (prop.kind === "bag" && prop.state === "open")) && Math.hypot(p.x - pose.x, p.y - pose.y) < 1.2));
                if (target && !target.prop.holderId && Math.hypot(target.pose.x - pose.x, target.pose.y - pose.y) < 1.2) {
                    const writing = target.prop.kind === "board";
                    const offset = Math.sin(progress * Math.PI * 2);
                    hand = { x: target.pose.x + (writing ? 0 : offset * 0.115),
                        y: target.pose.y + (writing ? offset * 0.14 : -0.036),
                        z: target.pose.z + (writing ? 0.62 + offset * 0.07 : target.prop.kind === "bag" ? 0.42 : 0.146) };
                }
            }
            const smile = selected && /smil|grin|laugh|미소|웃/.test(cut.action || "");
            const label = directedActor(ctx, queue, view, actor,
                smile ? { ...pose, activity: pose.activity + " smile" } : pose,
                rigs.has(actor.id) ? null : hand, chair, speaking, rigs.get(actor.id));
            if (!insert && (selected || speaking || camera.mode === "wide" || camera.mode === "group")) labels.push(label);
        }
        drawDepthFaces(ctx, queue, screen);
        if (insert && camera.overlay === true) drawInsert(ctx, insert.prop, insert.pose, view, screen, progress);
        if (rainOn) rain(ctx, screen, finite(cut.start, 0) + finite(cut.duration, 1) * progress);
        if (insert) {
            const { prop } = insert;
            const note = prop.screen && typeof prop.screen === "string" ? prop.label + " · " + prop.screen : prop.label;
            if (note) labels.push({ point: { x: screen.width * 0.5, y: screen.height * 0.93 }, name: note, fill: "#e5b45a" });
        }
        drawLabels(ctx, labels.sort((a, b) => Number(b.speaking) - Number(a.speaking)), screen, true);
    }

    function renderFrame(ctx, scene, cut, progress, screen) {
        const stage = {
            width: clamp(finite(scene?.stage?.width, 10), 4, 14),
            depth: clamp(finite(scene?.stage?.depth, 6), 3, 10),
            setting: scene?.stage?.setting,
            site: window.StudioLocations.site(scene),
            directed: Boolean(scene?.stage?.directed),
            rain: scene?.stage?.rain,
        };
        if (cut.blackout && progress >= finite(cut.blackoutAt, 0.72)) {
            ctx.fillStyle = "#000";
            ctx.fillRect(0, 0, screen.width, screen.height);
            return;
        }
        const queue = [];
        const actors = cut.cast || [];
        const poses = new Map(actors.map((actor) => [actor.id, actorPose(actor, cut, progress)]));
        const props = (cut.props || []).filter((prop) =>
            !(stage.directed && prop.kind === "phone" && prop.visible === false) && visibleAt(prop, progress));
        const placedProps = props.map((prop) => ({ prop, pose: propPose(prop, poses, progress, stage.directed) }));
        const camera = cut.camera || {};
        const insert = camera.mode === "insert" || /insert|인서트/i.test(camera.framing)
            ? placedProps.find(({ prop }) => camera.subjectIds?.includes(prop.id)) : null;
        const propTarget = insert?.pose;
        const target = propTarget && camera.track !== false
            ? { ...camera, targetX: propTarget.x, targetY: propTarget.y,
                targetZ: finite(camera.targetZ, propTarget.z + (insert.prop.kind === "board" ? 0.65 : 0.12)) }
            : camera;
        const view = cameraView(target, stage, progress, screen);
        if (stage.directed) return directedFrame(ctx, cut, stage, view, screen, poses, placedProps, insert, progress);
        drawStage(ctx, view, stage, screen);
        for (const { prop, pose } of placedProps) propBlock(ctx, queue, view, prop, pose, progress);
        const labels = actors.filter((actor) => visibleAt(actor, progress))
            .map((actor) => actorBlocks(ctx, queue, view, actor, poses.get(actor.id), poses.get(actor.armTarget)));
        queue.sort((first, last) => last.distance - first.distance);
        for (const face of queue) {
            polygon(ctx, face.points, face.fill, "rgba(32, 50, 71, .22)");
            const overlay = face.shade < 0 ? "255,255,255," : "14,26,41,";
            polygon(ctx, face.points, "rgba(" + overlay + Math.abs(face.shade) + ")");
        }
        if (insert?.prop.kind && camera.overlay !== false) drawInsert(ctx, insert.prop, insert.pose, view, screen, progress);
        else drawLabels(ctx, labels, screen);
    }

    function mount(container, plan, {jump,visibleIds,episode,limit}={}) {
        const stage = document.createElement("figure");
        stage.className = "studio-block-previs";
        const canvas = document.createElement("canvas");
        canvas.width = 960;
        canvas.height = 540;
        canvas.setAttribute("role", "img");
        canvas.setAttribute("aria-label", "인물과 카메라 배치를 재생하는 블록 프리비즈");
        const caption = document.createElement("figcaption");
        const sceneInfo = document.createElement("span");
        const format = document.createElement("span");
        format.textContent = "블록 프리비즈 · 무음";
        caption.append(sceneInfo, format);
        const tools = document.createElement('div');
        tools.className='previs-tools';
        function button(text,handler) {
            const node=document.createElement('button');
            node.type='button'; node.textContent=text; node.onclick=handler;
            tools.append(node);
            return node;
        }
        const prev=button('← 이전 컷',()=>jump?.(-1));
        const nextButton=button('다음 컷 →',()=>jump?.(1));
        const views=document.createElement('div');
        views.className='previs-views';
        const compare=document.createElement('div');
        compare.className='previs-compare'; compare.hidden=true;
        const referenceLabel=document.createElement('strong');
        const last=document.createElement('canvas');
        last.width=720; last.height=405;
        last.setAttribute('role','img');
        const photos=document.createElement('div');
        photos.className='previs-photos';
        compare.append(referenceLabel,last,photos);
        const compareButton=button('앞 컷과 비교',()=>display('cut'));
        const photoButton=button('장소 사진',()=>display('location'));
        let mode='', previous=null, refs=[], photoKey='', sceneNumber=0;
        async function showPhoto(r,area){
            function notice(text) {
                const n=document.createElement('div');
                n.className='photo-notice'; n.setAttribute('role','status');
                n.textContent=text;
                area.replaceChildren(n);
                return n;
            }
            const link=document.createElement('a');
            link.target='_blank';link.rel='noopener noreferrer';
            let url=r.url;
            if(r.private) {
                const lookup=window.StudioProduction?.locationPhoto;
                if(!lookup && /Mac/.test(navigator.platform)){
                    notice('장소 사진이 없으면 생성 검토에서 장소 이미지를 준비합니다.');
                    return;
                }
                if(!lookup) {
                    const n=notice('힉스필드에 등록된 사진입니다. 이 컴퓨터에서 제작실 실행기를 열고 같은 씬의 ‘장소 사진’을 눌러 주세요.');
                    link.textContent='로컬 제작실에서 보기 ↗';
                    link.href='http://127.0.0.1:48317/?'+new URLSearchParams({episode,limit,tab:'previs',scene:sceneNumber});
                    n.append(link);
                    return;
                }
                notice('힉스필드에서 '+r.label+' 사진을 불러오는 중…');
                try {
                    const file=await lookup(r.label);
                    if(new URL(file.url).protocol!=='https:') throw Error('장소 사진 주소를 확인하세요.');
                    url=file.url;
                } catch(e) {
                    notice(e.message||'힉스필드 연결을 확인한 뒤 다시 열어 주세요.');
                    if(area.isConnected)photoKey='';
                    return;
                }
            }
            if(!area.isConnected)return;
            const image=document.createElement('img');
            image.referrerPolicy='no-referrer';
            image.onerror=()=>{
                notice('사진을 불러오지 못했습니다. 장소 사진을 닫았다가 다시 열어 주세요.');
                if(area.isConnected)photoKey='';
            };
            link.href=url; image.alt=r.label; image.src=url;
            link.append(image);area.replaceChildren(link);
        }
        const order=visibleIds||plan.cuts.map(c=>c.id);
        function display(key) {
            mode=mode===key?'':key;
            refresh();
            draw();
        }
        function refresh() {
            const comparing=mode==='cut'&&previous;
            const photo=mode==='location'&&refs.length;
            views.classList.toggle('is-comparing',!!(comparing||photo));
            compare.hidden=!comparing&&!photo;
            last.hidden=!comparing;
            photos.hidden=!photo;
            compareButton.disabled=!previous;
            photoButton.disabled=!refs.length;
            photoButton.title=refs.length?'등록한 장소 사진과 대조':'이 장소에 등록된 사진이 없습니다';
            compareButton.setAttribute('aria-pressed',String(!!comparing));
            photoButton.setAttribute('aria-pressed',String(!!photo));
            if(comparing){
                referenceLabel.textContent='앞 컷 '+cutNumber(previous)+' · 마지막 화면';
                last.setAttribute('aria-label',referenceLabel.textContent);
                drawStill(last,scenes.get(previous.sceneId),previous,.999);
            } else if(photo) {
                referenceLabel.textContent=refs.map(r=>r.label).join(' · ')+(refs[0].private?' · 힉스필드':' · 사진 확대 ↗');
                const key=sceneNumber+'/'+refs.map(r=>r.label).join('/');
                if(photoKey===key)return;
                photoKey=key;
                photos.replaceChildren();
                for(const r of refs) {
                    const area=document.createElement('div');
                    area.className='photo-slot';photos.append(area);
                    showPhoto(r,area);
                }
            }
        }
        const currentFrame=document.createElement('div');
        currentFrame.className='previs-current';
        const currentLabel=document.createElement('strong');
        currentFrame.append(currentLabel,canvas);
        views.append(compare,currentFrame);
        stage.append(tools,views,caption);
        container.append(stage);

        const ctx = canvas.getContext("2d", { alpha: false });
        const scenes = new Map(plan.scenes.map((scene) => [scene.id, scene]));
        const cuts = new Map(plan.cuts.map((cut) => [cut.id, cut]));
        let current = null;
        let progress = 0;
        let destroyed = false;

        function draw() {
            if (destroyed || !ctx || !current) return;
            const bounds = canvas.getBoundingClientRect();
            const width = bounds.width || 960;
            const height = width * 9 / 16;
            const ratio = Math.min(window.devicePixelRatio || 1, 2);
            const bufferWidth = Math.max(1, Math.round(width * ratio));
            const bufferHeight = Math.max(1, Math.round(height * ratio));
            if (canvas.width !== bufferWidth || canvas.height !== bufferHeight) {
                canvas.width = bufferWidth;
                canvas.height = bufferHeight;
            }
            ctx.setTransform(bufferWidth / width, 0, 0, bufferHeight / height, 0, 0);
            renderFrame(ctx, scenes.get(current.sceneId), current, progress, { width, height });
        }

        // Held panels belong to the cut whose camera they keep.
        function cutNumber(cut) {
            const mine = [...cuts.values()].filter(c => c.sceneId === cut.sceneId);
            return mine.some(c => c.camera.held) ? mine.slice(0,mine.indexOf(cut)+1).filter((c,i) => !i || !c.camera.held).length : cut.number;
        }
        function show(shotId, amount = 0) {
            const next = cuts.get(shotId);
            if (destroyed || !next) return;
            if (current !== next) {
                const scene = scenes.get(next.sceneId);
                sceneInfo.textContent = [scene?.title, next.number ? "컷 " + cutNumber(next) : "",
                    scene?.stage?.directed ? next.camera?.framing : ""].filter(Boolean).join(" · ");
                canvas.dataset.shot = next.id;
                currentLabel.textContent='현재 컷 '+cutNumber(next)+' · '+(next.camera.framing||'프리비즈');
                const index=order.indexOf(next.id);
                prev.disabled=!jump||index<=0;
                nextButton.disabled=!jump||index>=order.length-1;
                const before=plan.cuts[plan.cuts.indexOf(next)-1];
                previous=before?.sceneId===next.sceneId?before:null;
                const nextRefs=window.StudioLocations.references(scene);
                if(!nextRefs.length) photoButton.textContent='장소 사진 없음';
                else photoButton.textContent='장소 사진';
                sceneNumber=plan.scenes.indexOf(scene)+1;
                refs=nextRefs;
                refresh();
            }
            current = next;
            progress = clamp(finite(amount, 0), 0, 1);
            draw();
        }

        const resize = new ResizeObserver(draw);
        resize.observe(canvas);
        if (plan.cuts.length) show(plan.cuts[0].id);
        return {
            canvas,
            show,
            destroy() {
                destroyed = true;
                resize.disconnect();
                stage.remove();
            },
        };
    }

    function drawStill(canvas, scene, cut, progress = 0.66) {
        const ctx = canvas.getContext("2d", { alpha: false });
        if (!ctx || !cut || !canvas.width || !canvas.height) return;
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        renderFrame(ctx, scene, cut, clamp(finite(progress, 0.66), 0, 1),
            { width: canvas.width, height: canvas.height });
        ctx.restore();
    }

    window.StudioPrevisPlayer = { mount, drawStill, actorPose, propPose, cameraView, contactRig };
})();
