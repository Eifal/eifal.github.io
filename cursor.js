(() => {
    const cursor = document.getElementById('cursor');
    if (!cursor) return;

    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
    if (!finePointer.matches) return;

    const arrow = cursor.querySelector('.cursor-arrow');
    const label = cursor.querySelector('.cursor-label');
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    const OFFSET_X = 18;
    const OFFSET_Y = 12;
    const STIFFNESS = 480;
    const DAMPING = 30;
    const MAX_LAG = 20;
    const MAX_TILT = 8;

    const ARROW_STIFFNESS = 240;
    const ARROW_DAMPING = 19;
    const MAX_POINTER_VELOCITY = 4000;
    const ARROW_ALIGN_SPEED_START = 40;
    const ARROW_ALIGN_SPEED_FULL = 420;
    const VELOCITY_SMOOTHING_MS = 42;
    const VELOCITY_DECAY = 8;
    // Resting arrow points up-left; this is its direction angle in screen degrees.
    const ARROW_REST_ANGLE = Math.atan2(-1, -1) * 180 / Math.PI;

    let mouseX = 0;
    let mouseY = 0;
    let labelX = 0;
    let labelY = 0;
    let velX = 0;
    let velY = 0;
    let arrowAngle = 0;
    let arrowAngleVel = 0;
    let pointerVelX = 0;
    let pointerVelY = 0;
    let lastPointerX = 0;
    let lastPointerY = 0;
    let lastMoveTime = 0;
    let rafId = null;
    let lastTime = 0;
    let visible = false;

    document.documentElement.classList.add('has-custom-cursor');

    const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

    const shortestAngle = (from, to) => {
        let delta = (to - from) % 360;
        if (delta > 180) delta -= 360;
        if (delta < -180) delta += 360;
        return delta;
    };

    function renderLabel() {
        const tilt = clamp(velX * 0.012, -MAX_TILT, MAX_TILT);
        label.style.transform = `translate3d(${labelX}px, ${labelY}px, 0) rotate(${tilt}deg)`;
    }

    function renderArrow() {
        const angle = reduceMotion.matches ? 0 : arrowAngle;
        arrow.style.transform = `translate3d(${mouseX}px, ${mouseY}px, 0) rotate(${angle}deg)`;
    }

    function snapLabel() {
        labelX = mouseX + OFFSET_X;
        labelY = mouseY + OFFSET_Y;
        velX = 0;
        velY = 0;
        renderLabel();
    }

    function resetMotion() {
        labelX = mouseX + OFFSET_X;
        labelY = mouseY + OFFSET_Y;
        velX = 0;
        velY = 0;
        arrowAngle = 0;
        arrowAngleVel = 0;
        pointerVelX = 0;
        pointerVelY = 0;
    }

    function tick(now) {
        rafId = null;
        let elapsed = (now - lastTime) / 1000;
        if (!(elapsed > 0)) elapsed = 0.016;
        lastTime = now;
        elapsed = Math.min(elapsed, 0.1);

        // Sub-step physics so motion stays stable even on slow frames.
        const steps = Math.max(1, Math.ceil(elapsed / 0.0167));
        const dt = elapsed / steps;
        const velocityDecay = Math.exp(-dt * VELOCITY_DECAY);
        let targetX = 0;
        let targetY = 0;
        let speed = 0;

        for (let step = 0; step < steps; step++) {
            targetX = mouseX + OFFSET_X;
            targetY = mouseY + OFFSET_Y;

            // Label spring follow, with a hard cap on how far it may trail.
            velX += ((targetX - labelX) * STIFFNESS - velX * DAMPING) * dt;
            velY += ((targetY - labelY) * STIFFNESS - velY * DAMPING) * dt;
            labelX += velX * dt;
            labelY += velY * dt;

            const dx = labelX - targetX;
            const dy = labelY - targetY;
            const distance = Math.hypot(dx, dy);
            if (distance > MAX_LAG) {
                const nx = dx / distance;
                const ny = dy / distance;
                labelX = targetX + nx * MAX_LAG;
                labelY = targetY + ny * MAX_LAG;
                const outwardVelocity = velX * nx + velY * ny;
                if (outwardVelocity > 0) {
                    velX -= outwardVelocity * nx;
                    velY -= outwardVelocity * ny;
                }
            }

            // Arrow "pulled by its tip": its direction follows the pointer's
            // travel direction (including circular motion), then springs back to rest.
            pointerVelX *= velocityDecay;
            pointerVelY *= velocityDecay;
            speed = Math.hypot(pointerVelX, pointerVelY);

            let desiredAngle = 0;
            if (speed > ARROW_ALIGN_SPEED_START) {
                const align = clamp(
                    (speed - ARROW_ALIGN_SPEED_START) / (ARROW_ALIGN_SPEED_FULL - ARROW_ALIGN_SPEED_START),
                    0,
                    1
                );
                const weight = align * align * (3 - 2 * align);
                const direction = Math.atan2(pointerVelY, pointerVelX) * 180 / Math.PI;
                desiredAngle = shortestAngle(ARROW_REST_ANGLE, direction) * weight;
            }
            // Pick the equivalent angle nearest to the current rotation so the
            // arrow keeps turning in the same sense during circular motion.
            const targetAngle = arrowAngle + shortestAngle(arrowAngle, desiredAngle);

            arrowAngleVel +=
                ((targetAngle - arrowAngle) * ARROW_STIFFNESS - arrowAngleVel * ARROW_DAMPING) * dt;
            arrowAngle += arrowAngleVel * dt;
        }

        renderLabel();
        renderArrow();

        const labelSettled =
            Math.abs(targetX - labelX) < 0.1 &&
            Math.abs(targetY - labelY) < 0.1 &&
            Math.abs(velX) < 0.5 &&
            Math.abs(velY) < 0.5;
        const arrowSettled =
            Math.abs(shortestAngle(0, arrowAngle)) < 0.05 &&
            Math.abs(arrowAngleVel) < 0.2 &&
            speed < 0.5;

        if (labelSettled && arrowSettled) {
            snapLabel();
            arrowAngle = 0;
            arrowAngleVel = 0;
            pointerVelX = 0;
            pointerVelY = 0;
            renderArrow();
        } else {
            rafId = requestAnimationFrame(tick);
        }
    }

    function startAnimation() {
        if (rafId === null && !reduceMotion.matches) {
            lastTime = performance.now();
            rafId = requestAnimationFrame(tick);
        }
    }

    function hideCursor() {
        visible = false;
        cursor.classList.remove('is-visible', 'is-down', 'is-hover');
        if (rafId !== null) {
            cancelAnimationFrame(rafId);
            rafId = null;
        }
    }

    window.addEventListener('pointermove', (event) => {
        if (event.pointerType && event.pointerType !== 'mouse') return;

        const firstMove = !visible;
        const now = performance.now();
        const nextX = event.clientX;
        const nextY = event.clientY;

        if (!firstMove && lastMoveTime) {
            const elapsed = now - lastMoveTime;
            if (elapsed > 0 && elapsed < 120) {
                const instantVelX = clamp(
                    ((nextX - lastPointerX) / elapsed) * 1000,
                    -MAX_POINTER_VELOCITY,
                    MAX_POINTER_VELOCITY
                );
                const instantVelY = clamp(
                    ((nextY - lastPointerY) / elapsed) * 1000,
                    -MAX_POINTER_VELOCITY,
                    MAX_POINTER_VELOCITY
                );
                const smoothing = 1 - Math.exp(-elapsed / VELOCITY_SMOOTHING_MS);
                pointerVelX += (instantVelX - pointerVelX) * smoothing;
                pointerVelY += (instantVelY - pointerVelY) * smoothing;
            } else {
                pointerVelX = 0;
                pointerVelY = 0;
            }
        }

        mouseX = nextX;
        mouseY = nextY;
        lastPointerX = nextX;
        lastPointerY = nextY;
        lastMoveTime = now;

        if (firstMove) {
            resetMotion();
            visible = true;
            cursor.classList.add('is-visible');
        }

        renderArrow();
        if (firstMove) renderLabel();

        const interactive = event.target instanceof Element && event.target.closest('a, button');
        cursor.classList.toggle('is-hover', Boolean(interactive));

        if (reduceMotion.matches) {
            arrowAngle = 0;
            arrowAngleVel = 0;
            pointerVelX = 0;
            pointerVelY = 0;
            renderArrow();
            snapLabel();
        } else {
            startAnimation();
        }
    }, { passive: true });

    window.addEventListener('pointerdown', (event) => {
        if (event.pointerType && event.pointerType !== 'mouse') return;
        cursor.classList.add('is-down');
    });

    window.addEventListener('pointerup', () => {
        cursor.classList.remove('is-down');
    });

    window.addEventListener('blur', hideCursor);
    document.documentElement.addEventListener('mouseleave', hideCursor);

    if (typeof reduceMotion.addEventListener === 'function') {
        reduceMotion.addEventListener('change', (event) => {
            if (!event.matches) return;
            if (rafId !== null) {
                cancelAnimationFrame(rafId);
                rafId = null;
            }
            if (visible) {
                arrowAngle = 0;
                arrowAngleVel = 0;
                pointerVelX = 0;
                pointerVelY = 0;
                renderArrow();
                snapLabel();
            }
        });
    }
})();
