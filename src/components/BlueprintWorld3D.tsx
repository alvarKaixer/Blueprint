import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';

/**
 * Scroll-driven 3D Blueprint architectural background inspired by Theoraux.
 * Renders floating wireframe floor stacks, dashed blueprint routes, dust particles,
 * and a perspective grid that smoothly scrub and tilt with scroll velocity & pointer parallax.
 */
export const BlueprintWorld3D: React.FC = () => {
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || typeof window === 'undefined') return;

    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    if (reduceMotion) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      return;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    renderer.setPixelRatio(dpr);
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setClearColor(0x000000, 0);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x091a3e, 0.036);

    const camera = new THREE.PerspectiveCamera(
      48,
      window.innerWidth / Math.max(1, window.innerHeight),
      0.1,
      120
    );
    camera.position.set(0, 1.8, 12.5);

    const worldGroup = new THREE.Group();
    scene.add(worldGroup);

    // Subtle perspective blueprint floor grid
    const grid = new THREE.GridHelper(64, 48, 0x38bdf8, 0x1e40af);
    grid.position.y = -4.2;
    const gridMaterials = Array.isArray(grid.material) ? grid.material : [grid.material];
    gridMaterials.forEach((m) => {
      m.transparent = true;
      m.opacity = 0.14;
    });
    worldGroup.add(grid);

    // Build architectural wireframe floor stacks (left, right, deep background)
    const stackSpecs = [
      { x: -7.2, y: -1.4, z: -2.5, floors: 4, w: 3.1, d: 2.3, rotY: 0.32, speed: 0.45 },
      { x: 7.4, y: 0.4, z: -3.2, floors: 5, w: 3.4, d: 2.5, rotY: -0.38, speed: 0.35 },
      { x: -5.6, y: 3.2, z: -9.5, floors: 3, w: 2.6, d: 2.0, rotY: 0.22, speed: 0.5 },
      { x: 5.8, y: -2.4, z: -10.0, floors: 4, w: 2.9, d: 2.2, rotY: -0.26, speed: 0.4 },
      { x: 0.0, y: 4.6, z: -15.5, floors: 3, w: 4.4, d: 2.6, rotY: 0.08, speed: 0.3 },
    ];

    const stacks: { group: THREE.Group; baseY: number; rotY: number; speed: number; phase: number }[] = [];
    const disposableGeos: THREE.BufferGeometry[] = [];
    const disposableMats: THREE.Material[] = [];

    const slabFillMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.045,
      depthWrite: false,
    });
    const slabEdgeMat = new THREE.LineBasicMaterial({
      color: 0x93c5fd,
      transparent: true,
      opacity: 0.26,
    });
    const accentEdgeMat = new THREE.LineBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.42,
    });
    const pillarMat = new THREE.LineBasicMaterial({
      color: 0x60a5fa,
      transparent: true,
      opacity: 0.18,
    });
    disposableMats.push(slabFillMat, slabEdgeMat, accentEdgeMat, pillarMat);

    stackSpecs.forEach((spec, sIdx) => {
      const group = new THREE.Group();
      group.position.set(spec.x, spec.y, spec.z);
      group.rotation.y = spec.rotY;

      const slabGeo = new THREE.BoxGeometry(spec.w, 0.16, spec.d);
      const edgesGeo = new THREE.EdgesGeometry(slabGeo);
      disposableGeos.push(slabGeo, edgesGeo);

      const floorGap = 0.85;
      for (let f = 0; f < spec.floors; f++) {
        const y = f * floorGap;
        const fill = new THREE.Mesh(slabGeo, slabFillMat);
        fill.position.y = y;
        group.add(fill);

        const wire = new THREE.LineSegments(edgesGeo, f === spec.floors - 1 ? accentEdgeMat : slabEdgeMat);
        wire.position.y = y;
        group.add(wire);
      }

      // Corner structural guide columns
      const topY = (spec.floors - 1) * floorGap + 0.35;
      const hx = spec.w * 0.46;
      const hz = spec.d * 0.46;
      const corners = [
        [-hx, -hz],
        [hx, -hz],
        [hx, hz],
        [-hx, hz],
      ];
      corners.forEach(([cx, cz]) => {
        const lineGeo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(cx, -0.3, cz),
          new THREE.Vector3(cx, topY, cz),
        ]);
        disposableGeos.push(lineGeo);
        group.add(new THREE.Line(lineGeo, pillarMat));
      });

      worldGroup.add(group);
      stacks.push({
        group,
        baseY: spec.y,
        rotY: spec.rotY,
        speed: spec.speed,
        phase: sIdx * 1.35,
      });
    });

    // Dashed blueprint route lines linking stacks
    const routePoints = [
      new THREE.Vector3(-7.2, 0.2, -2.5),
      new THREE.Vector3(-2.6, 1.4, -6.0),
      new THREE.Vector3(2.8, 0.9, -6.8),
      new THREE.Vector3(7.4, 2.2, -3.2),
    ];
    const routeCurve = new THREE.CatmullRomCurve3(routePoints);
    const routeGeo = new THREE.BufferGeometry().setFromPoints(routeCurve.getPoints(48));
    const routeMat = new THREE.LineDashedMaterial({
      color: 0x7dd3fc,
      dashSize: 0.35,
      gapSize: 0.24,
      transparent: true,
      opacity: 0.28,
    });
    const routeLine = new THREE.Line(routeGeo, routeMat);
    routeLine.computeLineDistances();
    worldGroup.add(routeLine);
    disposableGeos.push(routeGeo);
    disposableMats.push(routeMat);

    // Floating blueprint dust / drafting nodes
    const particleCount = 110;
    const positions = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 32;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 18;
      positions[i * 3 + 2] = -Math.random() * 24 + 4;
    }
    const particleGeo = new THREE.BufferGeometry();
    particleGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const particleMat = new THREE.PointsMaterial({
      color: 0xbae6fd,
      size: 0.08,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    const particles = new THREE.Points(particleGeo, particleMat);
    worldGroup.add(particles);
    disposableGeos.push(particleGeo);
    disposableMats.push(particleMat);

    // Scroll & pointer state
    let scrollTarget = 0;
    let scrollCurrent = 0;
    let scrollVelocity = 0;
    let lastScrollY = window.scrollY;
    let pointerX = 0;
    let pointerY = 0;
    let curPointerX = 0;
    let curPointerY = 0;

    const updateScroll = () => {
      const docHeight = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const y = window.scrollY;
      scrollVelocity = Math.max(-45, Math.min(45, (y - lastScrollY) * 0.45));
      lastScrollY = y;
      scrollTarget = Math.max(0, Math.min(1, y / docHeight));
    };

    const onPointerMove = (e: PointerEvent) => {
      pointerX = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      pointerY = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
    };

    const onResize = () => {
      const w = window.innerWidth;
      const h = Math.max(1, window.innerHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };

    window.addEventListener('scroll', updateScroll, { passive: true });
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });
    updateScroll();

    let rafId = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      rafId = window.requestAnimationFrame(animate);
      if (document.hidden) return;

      const t = clock.getElapsedTime();

      // Smoothly damp scroll, velocity, and pointer
      scrollCurrent += (scrollTarget - scrollCurrent) * 0.07;
      scrollVelocity *= 0.88;
      curPointerX += (pointerX - curPointerX) * 0.05;
      curPointerY += (pointerY - curPointerY) * 0.05;

      // Theoraux-inspired scroll-scrubbed camera + velocity tilt
      camera.position.x = curPointerX * 0.95 + Math.sin(scrollCurrent * Math.PI * 1.5) * 0.85;
      camera.position.y = 1.8 - scrollCurrent * 3.1 - curPointerY * 0.45;
      camera.position.z = 12.5 - scrollCurrent * 3.2;

      const velTilt = Math.max(-0.065, Math.min(0.065, -scrollVelocity * 0.0022));
      camera.rotation.y = -curPointerX * 0.07 + velTilt;
      camera.rotation.x = -0.06 - curPointerY * 0.04 + scrollCurrent * 0.08;
      camera.rotation.z = velTilt * 0.45;

      // Float architectural floor stacks gently
      for (const s of stacks) {
        s.group.position.y = s.baseY + Math.sin(t * s.speed + s.phase) * 0.24;
        s.group.rotation.y = s.rotY + Math.sin(t * 0.25 + s.phase) * 0.06 + scrollCurrent * 0.22;
      }

      particles.rotation.y = t * 0.015;
      particles.position.y = scrollCurrent * 1.4;

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', updateScroll);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', onResize);
      disposableGeos.forEach((g) => g.dispose());
      disposableMats.forEach((m) => m.dispose());
      grid.geometry.dispose();
      gridMaterials.forEach((m) => m.dispose());
      renderer.dispose();
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      ref={hostRef}
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden"
    />
  );
};
