'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion, MotionConfig, useReducedMotion } from 'framer-motion';
import {
  ArrowRight,
  ArrowUpRight,
  ArrowDown,
  ArrowUp,
  ArrowLeft,
  Menu,
  X,
  Play,
  Pause,
  RotateCcw,
  Plus,
  Sprout,
  Check,
  Trees,
  BookOpen,
  Sparkles,
  Coins,
  ListChecks,
  Timer,
  MoveHorizontal,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '@/components/providers/AppProviders';
import { HabiterraLogo } from '@/components/ui/HabiterraLogo';

// Willowvale. All geometry is generated locally, including the animated mill and stream.
// Coordinates are Y-up. Each vertex contains position, shaded RGB, and a motion group.
type V = [number, number, number];
const { sin, cos, PI } = Math;
const tau = PI * 2;
const clamp = (n: number, l: number, h: number) => Math.min(h, Math.max(l, n));
const plus = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const times = (a: V, f: number): V => [a[0] * f, a[1] * f, a[2] * f];
const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V) => times(a, 1 / (Math.hypot(...a) || 1));
const sun = unit([-0.8, 1.25, 0.66]);
const rotor: V = [1.98, 2.54, -0.72];
function buildIsland() {
  let seed = 817;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = (colors: number[]) => colors[Math.floor(rand() * colors.length)];
  const output: number[] = [];
  let group = 0;
  let transform = (p: V) => p;
  function face(a: V, b: V, c: V, color: number, origin: V) {
    const A = transform(a),
      B = transform(b),
      C = transform(c);
    let normal = unit(cross(sub(B, A), sub(C, A)));
    if (dot(normal, sub(A, transform(origin))) < 0) normal = times(normal, -1);
    const light = group === 1 ? 0.94 : group === 3 ? 1 : 0.79 + 0.27 * dot(normal, sun) + 0.08 * normal[1];
    const r = ((color >> 16) * light) / 255,
      g = (((color >> 8) & 255) * light) / 255,
      blue = ((color & 255) * light + Math.max(0, 1 - light) * 38) / 255;
    for (const p of [A, B, C]) output.push(...p, r, g, blue, group);
  }
  function quad(a: V, b: V, c: V, d: V, color: number, inside: V) {
    face(a, b, c, color, inside);
    face(a, c, d, color, inside);
  }
  // Oriented cuboids, tapered rings and faceted crowns share the same triangle buffer.
  function block(p: V, u: V, v: V, w: V, color: number) {
    const corners = Array.from({ length: 8 }, (_, i) =>
      plus(
        p,
        plus(times(u, i & 1 ? 0.5 : -0.5), plus(times(v, i & 2 ? 0.5 : -0.5), times(w, i & 4 ? 0.5 : -0.5))),
      ),
    );
    for (const [a, b, c, d] of [
      [0, 1, 3, 2],
      [4, 5, 7, 6],
      [0, 2, 6, 4],
      [1, 3, 7, 5],
      [0, 1, 5, 4],
      [2, 3, 7, 6],
    ])
      quad(corners[a], corners[b], corners[c], corners[d], color, p);
  }
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, col: number) =>
    block([x, y, z], [w, 0, 0], [0, h, 0], [0, 0, d], col);
  function beam(a: V, b: V, width: number, color: number, depth = width) {
    const dir = sub(b, a),
      r = unit(cross(dir, Math.abs(unit(dir)[2]) > 0.92 ? [1, 0, 0] : [0, 0, 1]));
    block(times(plus(a, b), 0.5), dir, times(r, width), times(unit(cross(dir, r)), depth), color);
  }
  function ring(p: V, x: number, z: number, count: number, turn = 0, rough = 0): V[] {
    return Array.from({ length: count }, (_, i) => {
      const a = turn + (i * tau) / count,
        f = 1 + rough * (rand() - 0.5);
      return plus(p, [sin(a) * x * f, 0, cos(a) * z * f]);
    });
  }
  function join(a: V[], b: V[], colors: number[], center: V) {
    a.forEach((v, i) => {
      const j = (i + 1) % a.length;
      quad(v, a[j], b[j], b[i], pick(colors), center);
    });
  }
  function taper(x: number, y: number, z: number, r: number, t: number, h: number, color: number, n = 9) {
    const a = ring([x, y, z], r, r, n),
      b = ring([x, y + h, z], t, t, n);
    const center: V = [x, y + h / 2, z];
    join(a, b, [color], center);
    for (let i = 1; i < n - 1; i++) {
      face(a[0], a[i], a[i + 1], color, center);
      if (t > 0) face(b[0], b[i], b[i + 1], color, center);
    }
  }
  function rock(x: number, y: number, z: number, w: number, h: number, d: number, col: number, n = 6) {
    const p: V = [x, y, z],
      offset = rand() * PI;
    const a = ring([x, y - 0.38 * h, z], w * 0.88, d * 0.88, n, offset, 0.27),
      b = ring([x, y + 0.32 * h, z], w * 0.9, d * 0.9, n, offset + 0.43, 0.27);
    join(a, b, [col], p);
    a.forEach((v, i) => {
      const j = (i + 1) % n;
      face(v, a[j], [x, y - h, z], col, p);
      face(b[i], b[j], [x, y + h, z], col, p);
    });
  }
  const bark = 0x805031,
    wood = 0xb46c3e,
    cream = 0xffe7bd,
    ivory = 0xfff6dc,
    trim = 0x753928,
    red = 0xd85832,
    teal = 0x286255,
    grass = 0xa8ce61;
  const leaves = [0x769f3c, 0x90b936, 0x508844, 0x39754b, 0xabc746];
  const petals = [0xf3858f, 0xffacaf, 0xf97380, 0xffc9ba];
  // Staggered strata with a grassy lip and hanging patches of moss.
  const count = 38;
  const rim = ring([0, 0, 0], 4.75, 4.28, count, 0, 0.083);
  const layer = (r: number, y: number, variation: number, jitter: number): V[] =>
    rim.map(([x, , z]) => {
      const k = r + (rand() - 0.5) * jitter;
      return [x * k, y + variation * (rand() - 0.5), z * k];
    });
  const middle: V = [0, -1, 0];
  const edge = layer(1.025, -0.18, 0.07, 0.02),
    loam = layer(1, -0.5, 0.3, 0.045),
    earth = layer(0.928, -1.04, 0.45, 0.086);
  const base = layer(0.73, -1.87, 0.57, 0.18),
    tip = layer(0.4, -2.73, 0.72, 0.2);
  rim.forEach((p, i) => face(p, rim[(i + 1) % count], [0, 0, 0], grass, middle));
  join(rim, edge, [0xb1d851, 0xb3d95c, 0x9dca4b], middle);
  join(edge, loam, [0x70a13c, 0x8bb73a, 0x89b945], middle);
  join(loam, earth, [0xc2834b, 0xb06c40, 0xb7753e, 0xcf9057], middle);
  join(earth, base, [0x9b6243, 0xac7147, 0x86523a, 0x995636], middle);
  join(base, tip, [0x644234, 0x865439, 0x744739, 0x925b42], middle);
  tip.forEach((p, i) => face(p, tip[(i + 1) % count], [0.3, -3.24, -0.3], 0x573c31, middle));
  for (let i = 0; i < 54; i++) {
    const a = (i * tau) / 54;
    if (a < 0.53 || a > 5.94 || Math.abs(a - 2.98) < 0.2) continue;
    const x = 4.64 * sin(a),
      z = 4.18 * cos(a);
    if (rand() < 0.45) {
      rock(x, -0.65, z, 0.22 + rand() * 0.24, 0.3 + rand() * 0.58, 0.3, pick([0xba8055, 0xb88055, 0x965f44]));
    }
    if (rand() < 0.58) {
      const size = 0.13 + rand() * 0.24;
      rock(x, 0.023, z, size, size * 0.85, size, pick(leaves));
      for (let j = 0; j < 3; j++)
        rock(x * 1.017, -0.25 - j * 0.26, z * 1.017, size * 0.68, 0.33, size * 0.71, leaves[2 + (j % 2)]);
    }
  }
  function pine(x: number, z: number, h: number) {
    taper(x, 0, z, h * 0.055, h * 0.025, h * 0.52, bark, 6);
    const shades = rand() > 0.52 ? [0x246551, 0x308257, 0x549f57] : [0x21574a, 0x286a4c, 0x3f8957];
    shades.forEach((col, i) =>
      taper(x, h * (0.14 + 0.195 * i), z, h * (0.24 - i * 0.036), 0, h * 0.475, col, 8),
    );
  }
  function tree(x: number, z: number, h: number, pink = false) {
    taper(x, 0, z, h * 0.072, h * 0.03, h * 0.81, bark, 7);
    const shades = pink ? petals : [0x7aa82b, 0x96c934, 0x72ac39, 0xb0cf42];
    for (let i = 0; i < 7; i++) {
      const a = i * 2.38,
        k = i === 6 ? 0 : 0.185 * h;
      const center: V = [x + k * sin(a), h * (i === 6 ? 0.93 : 0.56 + 0.04 * i), z + k * cos(a)];
      if (i < 5) beam([x, h * 0.29, z], center, h * 0.052, bark);
      rock(...center, h * 0.22, h * 0.218, h * 0.207, shades[i % 4], 7);
    }
  }
  // Stream, whitewater and a small drop over the front cliff.
  const river = [
    [-0.2, -4.13, 0.54],
    [0.35, -2.6, 0.66],
    [0.88, -1.34, 0.57],
    [1.23, -0.2, 0.51],
    [1.46, 1.12, 0.51],
    [1.36, 2.22, 0.64],
    [0.97, 3.36, 0.7],
    [0.74, 4.03, 0.56],
    [0.7, 4.3, 0.58],
  ];
  for (let i = 1; i < river.length; i++) {
    const [x, z, w] = river[i - 1],
      [X, Z, W] = river[i];
    for (const k of [1.16, 1]) {
      const y = k === 1 ? 0.052 : 0.021;
      group = k === 1 ? 2 : 0;
      quad(
        [x - w * k, y, z],
        [x + w * k, y, z],
        [X + W * k, y, Z],
        [X - W * k, y, Z],
        k === 1 ? 0x53cee0 : 0xe2c68c,
        middle,
      );
    }
    group = 0;
    for (const sign of [-1, 1]) {
      if (i > 6 || i === 5) continue;
      const r = rand() * 0.17 + 0.092;
      rock(x + sign * w, 0.055, z, r, r * 0.72, r * 0.89, pick([0xaba596, 0xd0c2a5, 0xa99984]));
    }
  }
  group = 3;
  for (let i = 0; i < 12; i++) {
    const x = 0.12 + i * 0.097,
      h = 1.45 + rand() * 0.86,
      k = 0.14 + rand() * 0.1;
    const strip = [
      [0.07, 4.19],
      [0.014, 4.41],
      [-0.29, 4.56],
      [-h, 4.56 + k],
    ];
    for (let j = 1; j < strip.length; j++) {
      const [y, z] = strip[j - 1],
        [Y, Z] = strip[j];
      quad([x, y, z], [x + 0.102, y, z], [x + 0.102, Y, Z], [x, Y, Z], 0x69dae5, middle);
    }
  }
  group = 0;
  // Curving stone path, flower patches and clipped grass.
  for (let i = 0; i < 11; i++) {
    const z = 0.62 + i * 0.316,
      x = -0.89 + 0.46 * sin(i * 0.52) - 0.036 * i;
    rock(x, 0.019, z, 0.33 + rand() * 0.1, 0.055, 0.207, pick([0xffdf9d, 0xf0c992, 0xefd1a5]));
  }
  for (let i = 0; i < 320; i++) {
    const x = rand() * 9 - 4.5,
      z = rand() * 8 - 4;
    if (
      (x / 4.6) ** 2 + (z / 4.06) ** 2 > 1 ||
      Math.abs(x - (z < 0.6 ? 0.92 + z * 0.33 : 1.22)) < 0.88 ||
      (z > 0 && x > -1.95 && x < 0)
    )
      continue;
    const r = 0.02 + 0.08 * rand();
    if (i % 6 === 0) {
      beam([x, 0, z], [x, 0.2, z], 0.022, teal);
      rock(x, 0.215, z, 0.083, 0.069, 0.076, pick([0xff5672, 0xffc230, ivory]), 5);
    } else if (i % 3 === 0) {
      for (const s of [-1, 0, 1])
        face([x - 0.032, 0, z], [x + 0.033, 0, z], [x + s * r, 0.08 + r, z + 0.014], pick(leaves), [
          x,
          0,
          z - 0.2,
        ]);
    } else rock(x, 0, z, r, 0.019, r * 0.69, pick([0xd9e863, 0x82ad40, 0xffeb9c]), 4);
  }
  for (const [x, z, h] of [
    [-3.5, -2, 2.78],
    [-2.76, -2.93, 3.72],
    [-2.09, -3.34, 2.6],
    [-0.98, -3.6, 3.43],
    [0.05, -3.15, 2.64],
    [0.72, -2.78, 1.9],
    [2.75, -2.69, 2.37],
    [3.53, -1.62, 2.95],
    [3.98, -0.64, 2.09],
    [-4.06, 1.17, 1.84],
    [-3.48, 2.17, 2.38],
    [3.53, 1.68, 1.55],
    [3, 2.59, 1.85],
    [-2.65, 3.08, 1.23],
  ])
    pine(x, z, h);
  tree(-3.27, -0.24, 2.72, true);
  tree(3.53, 0.36, 2.04, true);
  tree(-0.05, -1.87, 1.71);
  tree(2.24, 2.98, 1.06);
  for (const [x, z] of [
    [-3.4, 1.43],
    [-2.6, 0.44],
    [2.9, 1.89],
    [3.5, -0.45],
    [-2.28, 2.89],
    [-1.85, 3.44],
    [-4, -0.63],
    [0.06, 0.28],
    [2.75, -0.7],
    [1.75, 3.32],
  ]) {
    for (let j = 0; j < 5; j++)
      rock(
        x + rand() * 0.65 - 0.32,
        0.18,
        z + rand() * 0.4 - 0.2,
        0.26,
        0.23 + rand() * 0.21,
        0.24,
        pick(leaves),
      );
  }
  // The hill house. Local axes keep details attached when the house is turned.
  transform = ([x, y, z]) => [-1.08 + x * cos(0.21) + z * sin(0.21), y, -0.68 + z * cos(0.21) - x * sin(0.21)];
  box(0, 0.765, 0, 2.33, 1.53, 1.92, cream);
  box(0, 0.122, 0, 2.42, 0.24, 2.05, 0xbf956a);
  for (const s of [-1, 1]) {
    face([-1.16, 1.52, s * 0.958], [1.16, 1.52, s * 0.958], [0, 2.81, s * 0.958], cream, [0, 1.5, 0]);
    box(s * 1.14, 0.8, 0.949, 0.104, 1.52, 0.12, bark);
    box(s * 1.14, 0.8, -0.949, 0.104, 1.52, 0.12, bark);
    for (let i = 0; i < 8; i++) {
      const x = 0.095 + i * 0.18;
      beam(
        [x * s, 2.93 - x * 1.09, -1.23],
        [x * s, 2.93 - x * 1.09, 1.23],
        0.24,
        i % 2 === 0 ? red : 0xeb6738,
        0.28,
      );
    }
    for (const z of [-1.25, 1.25]) {
      beam([0, 2.9, z], [1.46 * s, 1.3, z], 0.13, trim);
      beam([0, 2.95, z + s * 0.074], [1.46 * s, 1.35, z + s * 0.074], 0.073, 0xffb270);
    }
    // Shutters, window panes, projecting sills and window boxes.
    const x = s * 0.78;
    box(x, 0.83, 0.982, 0.5, 0.65, 0.081, teal);
    for (const j of [-1, 1]) {
      box(x + j * 0.26, 0.83, 1.032, 0.108, 0.62, 0.065, 0x3f846e);
      for (const k of [-1, 1]) box(x + j * 0.098, 0.84 + k * 0.109, 1.034, 0.158, 0.188, 0.054, 0xffc060);
      box(s * 1.177, 0.8, j * 0.4, 0.07, 0.64, 0.51, teal);
      box(s * 1.221, 0.8, j * 0.4, 0.029, 0.52, 0.38, 0xffb753);
      box(s * 1.248, 0.8, j * 0.4, 0.03, 0.54, 0.037, bark);
    }
    box(x, 0.53, 1.08, 0.55, 0.126, 0.22, wood);
    for (let i = 0; i < 6; i++)
      rock(x - 0.22 + i * 0.088, 0.64, 1.16, 0.072, 0.075, 0.08, i % 2 ? 0xff6982 : 0x72923b, 5);
  }
  box(0, 2.95, 0, 0.2, 0.17, 2.61, trim);
  box(0, 0.612, 1, 0.76, 1.17, 0.13, trim);
  box(0, 0.604, 1.09, 0.59, 1.027, 0.064, 0x287365);
  for (const x of [-0.18, -0.06, 0.06, 0.18]) box(x, 0.6, 1.13, 0.014, 1.03, 0.014, 0x195646);
  rock(0.197, 0.54, 1.165, 0.053, 0.055, 0.05, 0xffbb30);
  for (let i = 0; i < 2; i++) box(0, 0.116 - i * 0.06, 1.22 + i * 0.22, 0.96 + i * 0.14, 0.16, 0.27, 0xe1bd8b);
  box(0, 1.302, 1.15, 1.04, 0.122, 0.612, wood);
  for (const x of [-0.429, 0.429]) box(x, 0.715, 1.37, 0.078, 1.13, 0.079, trim);
  rock(0, 2, 0.98, 0.351, 0.354, 0.06, trim, 12);
  rock(0, 2, 1.027, 0.262, 0.268, 0.052, 0xffbe4e, 12);
  box(0, 2, 1.086, 0.054, 0.536, 0.022, bark);
  box(0, 2, 1.087, 0.52, 0.054, 0.022, bark);
  box(-0.815, 2.5, -0.31, 0.405, 1.31, 0.436, 0xae5a3b);
  box(-0.815, 3.18, -0.31, 0.52, 0.18, 0.556, trim);
  for (let i = 0; i < 4; i++) {
    group = 6 + i;
    rock(-0.815, 3.32 + i * 0.25, -0.31, 0.132, 0.133, 0.131, ivory);
  }
  group = 0;
  transform = (p) => p;
  // A working windmill with tapered canvas sails.
  const [mx, my, mz] = rotor;
  taper(mx, 0, -1.63, 0.813, 0.485, 2.69, ivory, 12);
  taper(mx, 0, -1.63, 0.848, 0.811, 0.216, bark, 12);
  taper(mx, 2.64, -1.63, 0.791, 0.101, 0.866, red, 12);
  taper(mx, 2.59, -1.63, 0.75, 0.739, 0.116, trim, 12);
  taper(mx, 1.69, -1.63, 0.727, 0.72, 0.111, wood, 12);
  rock(mx, 3.54, -1.63, 0.12, 0.14, 0.12, 0xe7a537);
  box(mx, 0.473, -0.875, 0.435, 0.929, 0.157, teal);
  box(mx, 1.258, -0.95, 0.254, 0.347, 0.079, bark);
  box(mx, 1.26, -0.903, 0.18, 0.274, 0.04, 0xffbe4e);
  group = 1;
  for (let i = 0; i < 4; i++) {
    const a = (i * PI) / 2;
    const p = (u: number, v: number, d = 0): V => [
      mx + cos(a) * u - sin(a) * v,
      my + sin(a) * u + cos(a) * v,
      mz + d,
    ];
    beam(p(0, 0), p(1.495, 0), 0.066, bark);
    quad(p(0.446, 0), p(1.435, 0), p(1.435, 0.337), p(0.446, 0.115), ivory, [mx, my, mz - 1]);
    beam(p(0.446, 0.115), p(1.435, 0.337), 0.032, wood);
    for (let j = 0; j < 4; j++)
      beam(p(0.45 + j * 0.329, 0, 0.015), p(0.45 + j * 0.329, 0.12 + j * 0.073, 0.015), 0.03, wood);
  }
  group = 0;
  rock(mx, my, mz + 0.085, 0.172, 0.17, 0.115, bark, 9);
  rock(mx, my, mz + 0.164, 0.088, 0.096, 0.09, 0xe9af50);
  // Footbridge.
  const deck = (x: number) => 0.17 + 0.198 * cos((x - 1.35) * 1.49);
  for (let i = 0; i < 11; i++) {
    const x = 0.33 + i * 0.204;
    box(x, deck(x), 2.01, 0.192, 0.124, 0.87, i % 2 ? wood : 0xd68c4b);
  }
  for (const z of [1.614, 2.401]) {
    for (let i = 0; i <= 4; i++) {
      const x = 0.33 + i * 0.51;
      box(x, deck(x) + 0.16, z, 0.095, 0.554, 0.098, bark);
      if (i > 0) beam([x - 0.51, deck(x - 0.51) + 0.367, z], [x, deck(x) + 0.367, z], 0.057, wood);
    }
  }
  for (let i = 0; i < 5; i++) {
    const x = -3.04 + i * 0.45,
      z = 1.18 + 0.178 * i;
    box(x, 0.268, z, 0.09, 0.54, 0.095, wood);
    if (i < 4) for (const y of [0.189, 0.397]) beam([x, y, z], [x + 0.45, y, z + 0.178], 0.064, 0xd1995e);
  }
  // Small floating stones and pink petals.
  for (const [x, y, z, r] of [
    [-4.38, -1.54, 1.54, 0.28],
    [-4.64, -1.96, 1.36, 0.094],
    [3.9, -1.89, 1.33, 0.223],
    [2.46, -2.72, 1.42, 0.134],
    [-2.79, -2.5, 0.6, 0.146],
    [4.82, -1.02, -0.61, 0.1],
  ])
    rock(x, y, z, r, r * 1.25, r, pick([0xb18054, 0x915d43]));

  for (let i = 0; i < 38; i++) {
    group = 20 + i;
    const a = i * 2.4;
    rock((4.36 + rand()) * sin(a), (i / 38) * 5, (4.19 + rand()) * cos(a), 0.062, 0.019, 0.04, pick(petals), 4);
  }
  return new Float32Array(output);
}

// Shared orthographic camera, also used by the software fallback.
function camera(yaw: number, pitch: number): V[] {
  const right: V = [cos(yaw), 0, sin(yaw)];
  const eye: V = [-sin(yaw) * cos(pitch), sin(pitch), cos(yaw) * cos(pitch)];
  return [right, cross(eye, right), eye];
}
const vShader = `#version 300 es
  layout(location=0) in vec3 pos;
  layout(location=1) in vec3 color;
  layout(location=2) in float kind;
  uniform float t;
  uniform mat3 cam, light;
  uniform vec3 hub;
  uniform vec2 size;
  uniform bool baking;
  out vec3 base,shadow,point;
  flat out float part;
  void main(){
    part=kind;
    base=color;
    vec3 p=pos;
    if(kind==1.){
      float a=t*.46+.56;
      p.xy=hub.xy+mat2(cos(a),sin(a),-sin(a),cos(a))*(p.xy-hub.xy);
    }
    if(kind>=6. && kind<20.){
      float seed=(kind-6.)*.25;
      float f=fract(seed+t*.37);
      p+=vec3(-.64*f*f,1.35*f-seed,0.);
      base=vec3(1.,.988,.94);
    }
    if(kind>=20.){
      float s=pos.x*2.+pos.z;
      float seed=kind-20.;
      p.y+=mod(seed/38.*5.-t*.47,5.)-seed/38.*5.-1.;
      p.xz+=vec2(sin(s+t),cos(s*.6+t))*.23;
    }
    point=p;
    vec3 lp=p*light*vec3(.154,.154,-.105);
    shadow=lp*.5+.5;
    vec3 cp=p*cam;
    gl_Position=vec4(baking?lp:vec3((cp.xy-vec2(0.,.31))*size,cp.z*-.094),1.);
  }`;
const fShader = `#version 300 es
  precision highp float;
  in vec3 base,shadow,point;
  flat in float part;
  uniform float t;
  uniform bool baking;
  uniform sampler2D shadeMap;
  out vec4 frag;
  void main(){
    if(baking){if(part==1. || part>=3.)discard;frag=vec4(1.);return;}
    vec3 c=base;
    float alpha=1.;
    if(part==0. || part==2.){
      float occlusion=0.;
      float bias=.0011+min(.003,abs(dFdx(shadow.z))+abs(dFdy(shadow.z)))*.24;
      for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
        vec2 st=shadow.xy+vec2(float(i),float(j))*.00145;
        occlusion+=step(texture(shadeMap,st).r+bias,shadow.z);
      }
      c*=mix(vec3(1.),vec3(.68,.79,.85),occlusion/9.);
    }
    if(part==2.){
      float wave=sin(13.*point.z-4.*t+sin(point.x*8.))+cos(7.*point.x+t);
      c=mix(c,vec3(.85,1.,.99),smoothstep(1.68,2.,wave));
    }
    if(part==3.){
      float ripple=sin(41.*point.x+point.y)+sin(9.*point.y+t*6.);
      c=mix(vec3(.24,.76,.88),vec3(.96,1.,1.),.32+.17*ripple+.33*smoothstep(-.3,.05,point.y));
      alpha=smoothstep(-2.17,-.44,point.y);
    }
    if(part>=6. && part<20.)alpha=.89*(1.-smoothstep(3.34,4.8,point.y));
    frag=vec4(c,alpha);
  }`;

// Direct depth-buffer rasterization keeps the model draggable if GPU rendering is disabled.
function softwareView(canvas: HTMLCanvasElement, mesh: Float32Array) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  let prev = 0;
  const draw = (cam: V[], t: number, s: number, force = false) => {
    if (!force && performance.now() - prev < 65) return;
    prev = performance.now();
    const w = canvas.width,
      h = canvas.height,
      pixels = ctx.createImageData(w, h);
    const depth = new Float32Array(w * h).fill(-20);
    const pos = (i: number) => {
      let x = mesh[i],
        y = mesh[i + 1];
      const z = mesh[i + 2];
      if (mesh[i + 6] === 1) {
        const a = t * 0.46 + 0.56,
          dx = x - rotor[0],
          dy = y - rotor[1];
        x = rotor[0] + dx * cos(a) - dy * sin(a);
        y = rotor[1] + dx * sin(a) + dy * cos(a);
      }
      const p: V = [x, y, z];
      return [w * 0.5 + dot(cam[0], p) * s, h * 0.5 - (dot(cam[1], p) - 0.31) * s, dot(cam[2], p)];
    };
    for (let i = 0; i < mesh.length; i += 21) {
      const [ax, ay, az] = pos(i),
        [bx, by, bz] = pos(i + 7),
        [cx, cy, cz] = pos(i + 14);
      const d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
      if (Math.abs(d) < 0.01) continue;
      const l = Math.max(Math.ceil(Math.min(ax, bx, cx)), 0),
        r = Math.min(Math.max(ax, bx, cx), w - 1);
      const end = Math.min(Math.max(ay, by, cy), h - 1);
      for (let y = Math.max(0, Math.ceil(Math.min(ay, by, cy))); y <= end; y++) {
        for (let x = l; x <= r; x++) {
          const u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / d;
          const v = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / d;
          if (u < 0 || v < 0 || u + v > 1) continue;
          const z = u * az + v * bz + (1 - u - v) * cz,
            k = y * w + x;
          if (z <= depth[k]) continue;
          depth[k] = z;
          for (let j = 0; j < 3; j++) pixels.data[k * 4 + j] = 255 * mesh[i + 3 + j];
          pixels.data[k * 4 + 3] = 255;
        }
      }
    }
    ctx.putImageData(pixels, 0, 0);
  };
  return { draw, dispose: () => {}, gpu: false };
}

function makeView(canvas: HTMLCanvasElement) {
  const mesh = buildIsland();
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true });
  if (!gl) return softwareView(canvas, mesh);
  const program = gl.createProgram()!;
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vShader],
    [gl.FRAGMENT_SHADER, fShader],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
      throw new Error(gl.getShaderInfoLog(shader) || 'Shader compilation failed');
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  gl.useProgram(program);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, mesh, gl.STATIC_DRAW);
  for (let i = 0; i < 3; i++) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, i === 2 ? 1 : 3, gl.FLOAT, false, 28, i * 12);
  }
  const loc = (name: string) => gl.getUniformLocation(program, name);
  const camLoc = loc('cam'),
    timeLoc = loc('t'),
    sizeLoc = loc('size');
  const lightRight = unit(cross([0, 1, 0], sun));
  gl.uniformMatrix3fv(loc('light'), false, [...lightRight, ...cross(sun, lightRight), ...sun]);
  gl.uniform3fv(loc('hub'), rotor);
  // Bake static shadows once per scene instead of redrawing a shadow pass each frame.
  const depth = gl.createTexture(),
    fbo = gl.createFramebuffer();
  gl.bindTexture(gl.TEXTURE_2D, depth);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, 1024, 1024);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
  gl.drawBuffers([gl.NONE]);
  gl.readBuffer(gl.NONE);
  gl.enable(gl.DEPTH_TEST);
  gl.uniform1i(loc('baking'), 1);
  gl.uniform1i(loc('shadeMap'), 1);
  gl.viewport(0, 0, 1024, 1024);
  gl.clear(gl.DEPTH_BUFFER_BIT);
  gl.drawArrays(gl.TRIANGLES, 0, mesh.length / 7);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.deleteFramebuffer(fbo);
  gl.uniform1i(loc('baking'), 0);
  gl.uniform1i(loc('shadeMap'), 0);
  gl.enable(gl.BLEND);
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  return {
    gpu: true,
    draw(cam: V[], t: number, s: number) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniformMatrix3fv(camLoc, false, cam.flat());
      gl.uniform1f(timeLoc, t);
      gl.uniform2f(sizeLoc, (2 * s) / canvas.width, (2 * s) / canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, mesh.length / 7);
    },
    dispose() {
      gl.deleteBuffer(buffer);
      gl.deleteTexture(depth);
      gl.deleteProgram(program);
    },
  };
}

function Island({ paused, reset }: { paused: boolean; reset: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const state = useRef({ paused, reset });
  useEffect(() => {
    state.current = { paused, reset };
  }, [paused, reset]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let view = makeView(el);
    let yaw = 0.12,
      goal = yaw,
      pitch = 0.4,
      pointerX = 0,
      pointerY = 0,
      turn = 0,
      time = 0.34,
      last = 0,
      frame = 0;
    let visible = false,
      dirty = true,
      token = state.current.reset;
    let drag: null | { id: number; x: number; base: number } = null;
    const schedule = () => {
      if (!frame && visible && !document.hidden) frame = requestAnimationFrame(tick);
    };
    const paint = () => {
      const scale = Math.min(el.width / 11.54, el.height / 10.65);
      view?.draw(camera(yaw, pitch), time, scale, dirty);
      dirty = false;
    };
    function tick(now: number) {
      frame = 0;
      if (!visible || document.hidden) return;
      const { paused, reset } = state.current;
      if (reset !== token) {
        token = reset;
        turn = 0;
        pointerX = pointerY = 0;
        dirty = true;
      }
      const dt = Math.min(0.05, (now - last) / 1000);
      if (!dirty && !paused && dt < (view?.gpu ? 0.016 : 0.068)) {
        schedule();
        return;
      }
      last = now;
      if (!paused) time += dt;
      const scroll = paused ? 0 : clamp(window.scrollY / window.innerHeight, 0, 1);
      goal = 0.12 + turn + (paused || drag ? 0 : pointerX * 0.24 + sin(time * 0.62) * 0.043 + scroll * 0.66);
      const targetPitch = 0.398 + (paused ? 0 : pointerY * 0.081 + scroll * 0.148 + sin(time * 0.75) * 0.014);
      const ease = paused ? 1 : 1 - Math.exp(-dt * (drag ? 24 : 6));
      yaw += (goal - yaw) * ease;
      pitch += (targetPitch - pitch) * ease;
      paint();
      if (!paused) schedule();
    }
    const wake = () => {
      dirty = true;
      schedule();
    };
    const resize = () => {
      const ratio = Math.min(
        window.devicePixelRatio || 1,
        2,
        (view?.gpu ? 1480 : 610) / Math.max(1, el.clientWidth),
      );
      el.width = Math.max(1, Math.round(el.clientWidth * ratio));
      el.height = Math.max(1, Math.round(el.clientHeight * ratio));
      wake();
    };
    const down = (e: PointerEvent) => {
      if (e.button !== 0 || drag) return;
      el.setPointerCapture(e.pointerId);
      drag = { id: e.pointerId, x: e.clientX, base: yaw - 0.12 };
      turn = drag.base;
      el.dataset.dragging = 'true';
      wake();
    };
    const move = (e: PointerEvent) => {
      if (drag && e.pointerId === drag.id) {
        turn = drag.base + ((e.clientX - drag.x) * 5.6) / el.clientWidth;
        wake();
      } else if (!drag && e.pointerType === 'mouse') {
        pointerX = (2 * e.clientX) / window.innerWidth - 1;
        pointerY = (2 * e.clientY) / window.innerHeight - 1;
      }
    };
    const up = (e: PointerEvent) => {
      if (drag?.id !== e.pointerId) return;
      drag = null;
      el.dataset.dragging = 'false';
      wake();
    };
    const key = (e: KeyboardEvent) => {
      if (!['ArrowRight', 'ArrowLeft', 'Home'].includes(e.key)) return;
      e.preventDefault();
      turn = e.key === 'Home' ? 0 : turn + (e.key === 'ArrowRight' ? 1 : -1) * 0.36;
      wake();
    };
    const recover = () => {
      view = makeView(el);
      resize();
    };
    const lost = (event: Event) => {
      event.preventDefault();
      view = undefined;
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) wake();
    });
    const sizes = new ResizeObserver(resize);
    el.addEventListener('pointerdown', down);
    el.addEventListener('lostpointercapture', up);
    el.addEventListener('keydown', key);
    el.addEventListener('webglcontextlost', lost);
    el.addEventListener('webglcontextrestored', recover);
    window.addEventListener('pointermove', move, { passive: true });
    document.addEventListener('visibilitychange', wake);
    el.addEventListener('repaint', wake);
    observer.observe(el);
    sizes.observe(el);
    resize();
    paint();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      sizes.disconnect();
      view?.dispose();
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('lostpointercapture', up);
      el.removeEventListener('keydown', key);
      el.removeEventListener('repaint', wake);
      el.removeEventListener('webglcontextlost', lost);
      el.removeEventListener('webglcontextrestored', recover);
      window.removeEventListener('pointermove', move);
      document.removeEventListener('visibilitychange', wake);
    };
  }, []);
  useEffect(() => {
    ref.current?.dispatchEvent(new Event('repaint'));
  }, [paused, reset]);
  return (
    <canvas
      ref={ref}
      className="ht-island"
      tabIndex={0}
      role="img"
      aria-label="Willowvale, a floating island with a windmill, cottage and waterfall. Drag or use arrow keys to rotate. Home resets."
    />
  );
}

const navigation = [
  ['how-it-works', 'How it works'],
  ['features', 'Features'],
  ['your-world', 'Your world'],
  ['faq', 'FAQ'],
];
const steps = [
  {
    title: 'Choose one task.',
    body: 'Break a big assignment into smaller steps. Pick one you can finish today.',
    icon: ListChecks,
  },
  {
    title: 'Set aside time.',
    body: 'Link a focus timer to your task. A short, uninterrupted study session is enough to get started.',
    icon: Timer,
  },
  {
    title: 'Collect coins.',
    body: 'Finish tasks, meet your daily goals, or complete a focus session of at least 10 minutes to earn coins.',
    icon: Coins,
  },
  {
    title: 'Make it yours.',
    body: 'Spend your coins in the marketplace. Place a cottage, plant a tree, or connect streets in your own town.',
    icon: Trees,
  },
];
const questions = [
  [
    'What if I miss a few days?',
    'Your buildings stay right where you left them. After a break, short recovery missions help you ease back into studying.',
  ],
  [
    'How do I earn coins?',
    'Complete a task, finish a focus session of 10 minutes or more, reach a daily goal, or take on a recovery mission. Your coins go into your wallet for the marketplace.',
  ],
  [
    'Can I change my town later?',
    'Yes. Move buildings, rotate supported items, or put them back into your inventory and use them again later.',
  ],
  [
    'How does the AI mentor work?',
    'The mentor uses your unfinished tasks, focus history and study patterns to suggest what to work on next. It uses Gemini when available and can fall back to built-in suggestions. It cannot change your wallet.',
  ],
];
// The hill profiles share an x axis. Each row is 200 viewBox units apart.
// A translating pair of sine waves changes the silhouette, never the footer baseline.
const ridges = [
  { color: '', y: [38, 116, 173, 160, 110, 150, 146, 79, 21], amp: 17, speed: 0.63, wave: 730 },
  { color: '#becdae', y: [92, 111, 185, 191, 165, 146, 169, 112, 60], amp: 18, speed: 0.76, wave: 845 },
  { color: '#b6c9a9', y: [114, 172, 221, 214, 190, 203, 213, 155, 99], amp: 14, speed: 0.9, wave: 890 },
  { color: '#8fac8e', y: [139, 197, 231, 234, 212, 222, 227, 191, 121], amp: 15, speed: 0.98, wave: 950 },
  { color: '#49715c', y: [176, 216, 242, 245, 227, 236, 238, 214, 158], amp: 12, speed: 1.12, wave: 995 },
  { color: '#244b3c', y: [204, 232, 252, 250, 242, 249, 251, 230, 185], amp: 11, speed: 1.22, wave: 1060 },
];

function ridgeHeight(layer: number, x: number, time: number) {
  const { y, amp, speed, wave } = ridges[layer];
  const i = Math.min(7, Math.floor(x / 200));
  const u = x / 200 - i;
  const a = y[Math.max(0, i - 1)],
    b = y[i],
    c = y[i + 1],
    d = y[Math.min(8, i + 2)];
  const resting = b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)));
  const phase = (tau * x) / wave - time * speed + layer * 0.78;
  return resting + amp * (0.86 * sin(phase) + 0.34 * sin(phase * 1.68 + time * 0.22));
}

function ridgePath(layer: number, t: number) {
  // Join the sampled heights with quadratic curves, using shared midpoints for smooth tangents.
  let last = ridgeHeight(layer, 0, t);
  let path = 'M0 ' + last.toFixed(2);
  for (let x = 50; x <= 1600; x += 50) {
    const next = ridgeHeight(layer, x, t);
    path += 'Q' + (x - 50) + ' ' + last.toFixed(2) + ' ' + (x - 25) + ' ' + ((last + next) / 2).toFixed(2);
    last = next;
  }
  return path + 'L1600 ' + last.toFixed(2) + 'V276H0Z';
}

const distantPines = Array.from({ length: 48 }, (_, i) => {
  const k = i % 24;
  const x = k * 19 + 4;
  return { x: i < 24 ? x : 1600 - x, height: (41 + 18 * sin(i * 7.94) + 12 * cos(i * 1.43)) * (1 - k / 32) };
});
const closePines = [
  { x: 13, height: 140 },
  { x: 73, height: 99 },
  { x: 122, height: 78 },
  { x: 180, height: 55 },
  { x: 1412, height: 65 },
  { x: 1485, height: 98 },
  { x: 1542, height: 128 },
  { x: 1591, height: 151 },
];
// Tree coordinates run from the crown to the roots. A gust travels left to right.
// Only the crowns lean fully; the bottom of each trunk stays on its own ridge.
const pineOutline = [
  [0, 0],
  [-6, 15],
  [-3, 14],
  [-10, 23],
  [-6, 22],
  [-14, 34],
  [-10, 33],
  [-18, 46],
  [-12, 44],
  [-21, 58],
  [-3, 56],
  [-3, 65],
  [3, 65],
  [3, 56],
  [21, 58],
  [12, 44],
  [18, 46],
  [10, 33],
  [14, 34],
  [6, 22],
  [10, 23],
  [3, 14],
  [6, 15],
];

function wind(x: number, t: number) {
  const gust = t * 1.92 - x * 0.012;
  return 0.045 + 0.095 * sin(gust) + 0.042 * sin(gust * 1.77 + 0.7) + 0.026 * sin(t * 4.36 - x * 0.029);
}
function pineTransform({ x, height }: (typeof distantPines)[number], t: number) {
  const s = height / 65;
  const lean = wind(x, t) * 0.82;
  const root = ridgeHeight(2, x, t) + 7;
  return `matrix(${s.toFixed(4)} 0 ${(-s * lean).toFixed(4)} ${s.toFixed(4)} ${(x + height * lean).toFixed(2)} ${(root - height).toFixed(2)})`;
}
function pinePath({ x, height }: (typeof closePines)[number], t: number) {
  const y = ridgeHeight(4, x, t) + 9;
  const lean = wind(x, t);
  return (
    'M' +
    pineOutline
      .map(([dx, dy]) => {
        const f = 1 - dy / 65;
        const tip = height * f * f * lean;
        return (x + (dx * height) / 65 + tip).toFixed(2) + ' ' + (y - height * f + tip * lean * 0.5).toFixed(2);
      })
      .join('L') +
    'Z'
  );
}

function Landscape({ prefix, paused }: { prefix: string; paused: boolean }) {
  const svg = useRef<SVGSVGElement>(null);
  const clock = useRef(prefix === 'ht-dawn' ? 0 : 2.35);
  useEffect(() => {
    const node = svg.current;
    if (!node || paused) return;
    const layers = node.querySelectorAll<SVGPathElement>('[data-ridge]');
    const far = node.querySelectorAll<SVGUseElement>('[data-distant]');
    const near = node.querySelectorAll<SVGPathElement>('[data-near]');
    let frame = 0,
      previous = 0,
      visible = false;
    function draw(now: number) {
      if (previous) {
        clock.current += Math.min(0.08, (now - previous) / 1000);
      }
      previous = now;
      const t = clock.current;
      layers.forEach((layer, i) => layer.setAttribute('d', ridgePath(i, t)));
      far.forEach((tree, i) => tree.setAttribute('transform', pineTransform(distantPines[i], t)));
      near.forEach((tree, i) => tree.setAttribute('d', pinePath(closePines[i], t)));
      frame = requestAnimationFrame(draw);
    }
    function sync() {
      cancelAnimationFrame(frame);
      previous = 0;
      if (visible && !document.hidden) frame = requestAnimationFrame(draw);
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    observer.observe(node);
    document.addEventListener('visibilitychange', sync);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      document.removeEventListener('visibilitychange', sync);
    };
  }, [paused]);
  const start = prefix === 'ht-dawn' ? 0 : 2.35;
  return (
    <svg ref={svg} className="ht-hills" aria-hidden="true" viewBox="0 0 1600 265" preserveAspectRatio="none">
      <defs>
        <path id={prefix + '-fir'} d={'M' + pineOutline.map((p) => p.join(' ')).join('L') + 'Z'} />
        <linearGradient id={prefix + '-distant'} x2="0" y2="1">
          <stop stopColor="#b5c8aa" stopOpacity=".4" />
          <stop offset="1" stopColor="#dce2c8" stopOpacity=".22" />
        </linearGradient>
      </defs>
      {ridges.map(({ color }, i) => (
        <g key={i}>
          {i === 2 && (
            <g fill="#99b69a" opacity=".56">
              {distantPines.map((tree) => (
                <use
                  key={tree.x}
                  data-distant=""
                  href={'#' + prefix + '-fir'}
                  transform={pineTransform(tree, start)}
                />
              ))}
            </g>
          )}
          {i === 4 && (
            <g fill="#71977d">
              {closePines.map((tree) => (
                <path key={tree.x} data-near="" d={pinePath(tree, start)} />
              ))}
            </g>
          )}
          <path
            data-ridge=""
            fill={color || 'url(#' + prefix + '-distant)'}
            opacity={i === 1 ? 0.38 : 1}
            d={ridgePath(i, start)}
          />
        </g>
      ))}
    </svg>
  );
}

function Sky() {
  return (
    <div className="ht-sky" aria-hidden="true">
      <div className="ht-sun" />
      <svg className="ht-clouds" viewBox="0 0 680 600" fill="#fffdf9">
        <defs>
          <path
            id="ht-cloud"
            d="M1 33c4-9 17-11 27-10C33 6 47 0 63 3c9 2 16 7 20 16 9-6 22-3 26 7q18 0 24 8c-21 3-109 4-132-1Z"
          />
          <path id="ht-bird" d="M0 0q10-2 15 9 3-12 17-13Q20 2 16 14Q11 4 0 0Z" />
        </defs>
        <g className="ht-sail">
          <use href="#ht-cloud" transform="translate(16 185) scale(.81)" />
          <use href="#ht-cloud" transform="translate(506 104) scale(1.47)" />
        </g>
        <g className="ht-sail ht-late">
          <use href="#ht-cloud" transform="translate(84 66) scale(.51)" />
          <use href="#ht-cloud" transform="translate(595 288) scale(.83)" />
        </g>
        <g fill="#345c48" className="ht-flock">
          <use href="#ht-bird" transform="translate(77 136) rotate(12) scale(.7)" />
          <use href="#ht-bird" transform="translate(105 111) rotate(-7) scale(.97)" />
          <use href="#ht-bird" transform="translate(147 127) rotate(-8) scale(.56)" />
        </g>
        <g fill="#d99843">
          {[
            [52, 252, 1],
            [624, 171, 0.78],
            [551, 66, 0.83],
            [24, 378, 0.66],
            [648, 363, 1],
            [177, 482, 0.58],
          ].map(([x, y, k], i) => (
            <path
              key={i}
              transform={`translate(${x} ${y}) scale(${k})`}
              className="ht-twinkle"
              style={{ animationDelay: -i * 0.43 + 's' }}
              d="M0 -12Q1 -1 9 0Q1 1 0 12Q-1 1 -9 0Q-1 -1 0 -12"
            />
          ))}
        </g>
      </svg>
    </div>
  );
}

function Sprite({ name }: { name: string }) {
  return (
    <span
      aria-hidden="true"
      className="ht-sprite"
      style={{ backgroundImage: 'url(/assets/world/' + name + '.png)' }}
    />
  );
}

function Journey({
  playing,
  setPlaying,
  step,
  select,
}: {
  playing: boolean;
  setPlaying: (p: boolean) => void;
  step: number;
  select: (n: number) => void;
}) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => {
      if (step === steps.length - 1) setPlaying(false);
      else select(step + 1);
    }, 4000);
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting && window.scrollY > (ref.current?.offsetTop ?? 0)) setPlaying(false);
    });
    if (ref.current) observer.observe(ref.current);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
    };
  }, [playing, step, setPlaying, select]);
  return (
    <section id="how-it-works" ref={ref} className="ht-journey ht-section">
      <div className="ht-wrap ht-columns">
        <div>
          <div className="ht-kicker">
            <Sprout />
            How it works
          </div>
          <h2>
            From a study session
            <br />
            to a <em>little town.</em>
          </h2>
          <div className="ht-stages">
            {steps.map((item, i) => (
              <button
                type="button"
                aria-pressed={step === i}
                key={item.title}
                onClick={() => {
                  select(i);
                  setPlaying(false);
                }}
              >
                <span>0{i + 1}</span>
                <span>{item.title}</span>
                <ArrowUpRight size={22} />
              </button>
            ))}
          </div>
        </div>
        <div className="ht-player">
          <div className="ht-demo">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={step}
                initial={{ opacity: 0, y: 14, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -12, scale: 0.97 }}
                transition={{ duration: 0.24 }}
                className="ht-demo-inner"
              >
                {step === 0 ? (
                  <div className="ht-paper">
                    <div>
                      <BookOpen /> Today’s plan
                    </div>
                    {['Review lecture notes', 'Practice binary search', 'Sketch the project flow'].map(
                      (label, i) => (
                        <motion.div
                          key={label}
                          initial={{ opacity: 0, x: 10 }}
                          whileInView={{ opacity: 1, x: 0 }}
                          transition={{ delay: i * 0.11 }}
                        >
                          <span>{i === 0 && <Check size={15} />}</span>
                          {label}
                        </motion.div>
                      ),
                    )}
                  </div>
                ) : step === 1 ? (
                  <div className="ht-clock">
                    <svg viewBox="0 0 220 220" aria-hidden="true">
                      <circle cx="110" cy="110" r="103" fill="none" stroke="#dedbca" strokeWidth="5" />
                      <motion.circle
                        cx="110"
                        cy="110"
                        r="103"
                        fill="none"
                        stroke="#44765d"
                        strokeLinecap="round"
                        strokeWidth="6"
                        initial={{ pathLength: 0 }}
                        animate={{ pathLength: 0.82 }}
                        transition={{ duration: 1.3 }}
                      />
                    </svg>
                    <Timer size={25} />
                    <strong>25:00</strong>
                    <span>Deep focus</span>
                  </div>
                ) : step === 2 ? (
                  <div className="ht-coins">
                    {[0, 1, 2].map((i) => (
                      <motion.div
                        key={i}
                        initial={{ rotateY: 180, y: -30, opacity: 0 }}
                        animate={{ rotateY: 0, y: 0, opacity: 1 }}
                        transition={{ duration: 0.5, delay: i * 0.1 }}
                      >
                        <Sprout />
                      </motion.div>
                    ))}
                  </div>
                ) : (
                  <div className="ht-village">
                    {['pine-tree', 'exclusive-cottage', 'cherry-tree'].map((key, i) => (
                      <motion.div
                        key={key}
                        initial={{ y: -24, scale: 0.64 }}
                        animate={{ y: 0, scale: 1 }}
                        transition={{ type: 'spring', delay: i * 0.13 }}
                      >
                        <Sprite name={key} />
                      </motion.div>
                    ))}
                  </div>
                )}
              </motion.div>
            </AnimatePresence>
          </div>
          <div className="ht-description" aria-live={playing ? 'off' : 'polite'}>
            <h3>{steps[step].title}</h3>
            <p>{steps[step].body}</p>
          </div>
          <div className="ht-controls">
            <button
              type="button"
              aria-label={playing ? 'Pause tour' : 'Play tour'}
              onClick={() => {
                if (!playing && step === 3) select(0);
                setPlaying(!playing);
              }}
            >
              {playing ? <Pause size={17} /> : <Play size={17} />}
            </button>
            <div className="ht-track">
              {steps.map((item, i) => (
                <span key={item.title}>
                  <b
                    key={playing ? 'playing' : 'still'}
                    className={i === step && playing ? 'ht-fill' : ''}
                    style={{ width: i < step || (!playing && i === step) ? '100%' : '0%' }}
                  />
                </span>
              ))}
            </div>
            <button
              type="button"
              aria-label="Previous step"
              onClick={() => {
                setPlaying(false);
                select((step + 3) % 4);
              }}
            >
              <ArrowLeft size={19} />
            </button>
            <button
              type="button"
              aria-label="Next step"
              onClick={() => {
                setPlaying(false);
                select((step + 1) % 4);
              }}
            >
              <ArrowRight size={19} />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

const tools = [
  {
    icon: Sparkles,
    name: 'AI mentor',
    title: 'Know where to start.',
    body: 'Your mentor looks at deadlines, unfinished work and past focus sessions to suggest a realistic next step.',
    sample:
      'You have 20 minutes before class. Review the two examples you missed yesterday, then try one without looking.',
    tag: 'Example suggestion',
  },
  {
    icon: BookOpen,
    name: 'Smart notes',
    title: 'Turn notes into questions.',
    body: 'Paste your notes, review suggested flashcards and quiz yourself to see which topics need another pass.',
    sample: 'Which data structure processes the oldest item first?',
    tag: 'Practice flashcard',
  },
  {
    icon: RefreshCw,
    name: 'Recovery',
    title: 'Pick up where you left off.',
    body: 'A busy week won’t cost you your town. Short recovery missions help you rebuild a study routine at your own pace.',
    sample: 'Open your last set of notes. Spend 10 minutes writing down three things you remember.',
    tag: 'Example mission',
  },
];
function Features() {
  const [active, setActive] = useState(0);
  const [flipped, setFlip] = useState(false);
  const tool = tools[active];
  return (
    <section className="ht-section ht-features" id="features">
      <div className="ht-wrap">
        <div className="ht-kicker">
          <Sprout />
          Features
        </div>
        <h2>
          Study at <em>your pace.</em>
        </h2>
        <div className="ht-switch">
          {tools.map(({ icon: Icon, name }, i) => (
            <button
              type="button"
              key={name}
              aria-pressed={active === i}
              onClick={() => {
                setActive(i);
                setFlip(false);
              }}
            >
              <Icon size={18} />
              {name}
            </button>
          ))}
        </div>
        <motion.div
          className="ht-tool"
          key={active}
          initial={{ opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
        >
          <div>
            <h3>{tool.title}</h3>
            <p>{tool.body}</p>
          </div>
          <div className="ht-example">
            <div className="ht-kicker">
              <tool.icon />
              {flipped ? 'Answer' : tool.tag}
            </div>
            <p aria-live="polite">
              {flipped ? 'A queue. The first item in is the first item out (FIFO).' : tool.sample}
            </p>
            {active === 1 && (
              <button type="button" onClick={() => setFlip(!flipped)}>
                <RefreshCw size={14} />
                {flipped ? 'Show question' : 'Show answer'}
              </button>
            )}
          </div>
        </motion.div>
      </div>
    </section>
  );
}

const objects = [
  ['cherry-tree', 'Cherry tree'],
  ['small-house', 'House'],
  ['library', 'Library'],
  ['pine-tree', 'Pine'],
  ['flower-garden', 'Flowers'],
  ['', 'Clear'],
];
const initialTown = [3, 1, 0, 2, 3, 4, 0, 4, 3, 1, 3, 4, -1, 0, 3];
function World({ href }: { href: string }) {
  const [town, setTown] = useState(initialTown);
  const [chosen, setChosen] = useState(0);
  const [note, setNote] = useState('');
  return (
    <section className="ht-section ht-world" id="your-world">
      <div className="ht-wrap ht-columns">
        <div>
          <div className="ht-kicker">
            <Trees />
            Your world
          </div>
          <h2>
            Try the <em>builder.</em>
          </h2>
          <p>Pick an item, then tap a plot to place it. Try a new layout here without spending any coins.</p>
          <div className="ht-items">
            {objects.map(([key, label], i) => (
              <button type="button" key={label} aria-pressed={chosen === i} onClick={() => setChosen(i)}>
                {key ? <Sprite name={key} /> : <X />}
                {label}
              </button>
            ))}
          </div>
          <Link href={href} className="ht-inline">
            Explore the marketplace <ArrowUpRight size={17} />
          </Link>
        </div>
        <div>
          <div className="ht-grid">
            {town.map((id, i) => (
              <button
                type="button"
                key={i}
                aria-label={`Plot ${i + 1}, ${objects[id]?.[1] || 'empty'}. ${chosen === 5 ? 'Clear' : 'Place ' + objects[chosen][1]}`}
                onClick={() => {
                  setTown((old) => old.map((v, j) => (i === j ? (chosen === 5 ? -1 : chosen) : v)));
                  setNote(
                    chosen === 5 ? 'Cleared plot ' + (i + 1) : objects[chosen][1] + ' on plot ' + (i + 1),
                  );
                }}
              >
                {id >= 0 && (
                  <motion.span
                    key={id}
                    initial={{ scale: 0.5, y: -14 }}
                    whileInView={{ scale: 1, y: 0 }}
                    viewport={{ once: true }}
                    transition={{ type: 'spring', damping: 13 }}
                  >
                    <Sprite name={objects[id][0]} />
                  </motion.span>
                )}
              </button>
            ))}
          </div>
          <div className="ht-under">
            <span aria-live="polite">{note || 'Preview only · Changes aren’t saved'}</span>
            <button
              type="button"
              onClick={() => {
                setTown(initialTown);
                setNote('');
                setChosen(0);
              }}
            >
              <RotateCcw size={15} />
              Reset
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

function FAQ() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <section className="ht-section ht-faq" id="faq">
      <div className="ht-wrap ht-columns">
        <div>
          <div className="ht-kicker">
            <Sprout />
            FAQ
          </div>
          <h2>
            Good to <em>know.</em>
          </h2>
        </div>
        <div>
          {questions.map(([q, a], i) => (
            <div className="ht-question" key={q}>
              <button
                type="button"
                aria-controls={'ht-answer-' + i}
                aria-expanded={open === i}
                onClick={() => setOpen(open === i ? null : i)}
              >
                {q}
                <Plus size={23} />
              </button>
              <div id={'ht-answer-' + i} aria-hidden={open !== i}>
                <div>
                  <p>{a}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export default function LandingPage() {
  const { user } = useAuth();
  const [menu, setMenu] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [paused, setPaused] = useState<boolean | null>(null);
  const [reset, setReset] = useState(0);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const reduce = useReducedMotion();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(id);
  }, []);
  const stop = paused ?? (ready && !!reduce);
  const destination = user ? (user.onboardingCompleted ? '/dashboard' : '/onboarding') : '/register';
  const primary = user ? (user.onboardingCompleted ? 'Open dashboard' : 'Finish setup') : 'Start building';
  useEffect(() => {
    const scroll = () => setScrolled(window.scrollY > 20);
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenu(false);
    };
    scroll();
    window.addEventListener('scroll', scroll, { passive: true });
    window.addEventListener('keydown', escape);
    return () => {
      window.removeEventListener('scroll', scroll);
      window.removeEventListener('keydown', escape);
    };
  }, []);
  return (
    <MotionConfig reducedMotion="user">
      <div className={'ht-page' + (stop ? ' ht-stop' : '')} id="home">
        <style>{landingStyles}</style>
        <header className={'ht-header' + (scrolled || menu ? ' ht-solid' : '')}>
          <div className="ht-wrap ht-bar">
            <div className="ht-brand">
              <HabiterraLogo />
            </div>
            <nav id="ht-navigation" className={'ht-nav' + (menu ? ' ht-show' : '')} aria-label="Main">
              {navigation.map(([id, label]) => (
                <a key={id} href={'#' + id} onClick={() => setMenu(false)}>
                  {label}
                </a>
              ))}
              {!user && (
                <Link className="ht-mobile-login" href="/login" onClick={() => setMenu(false)}>
                  Sign in
                </Link>
              )}
            </nav>
            <div className="ht-account">
              {!user && (
                <Link className="ht-login" href="/login">
                  Sign in
                </Link>
              )}
              <Link className="ht-btn ht-small" href={destination}>
                {user ? primary : 'Get started'} <ArrowUpRight size={17} />
              </Link>
              <button
                type="button"
                className="ht-menu"
                aria-expanded={menu}
                aria-label="Toggle navigation"
                aria-controls="ht-navigation"
                onClick={() => setMenu(!menu)}
              >
                {menu ? <X /> : <Menu />}
              </button>
            </div>
          </div>
        </header>
        <main>
          <section className="ht-hero" aria-label="Welcome to HABITERRA">
            <Landscape prefix="ht-dawn" paused={stop} />
            <div className="ht-wrap ht-stage">
              <div className="ht-copy">
                <div className="ht-kicker ht-in">
                  <Sprout size={20} strokeWidth={1.85} /> Study planner &amp; world builder
                </div>
                <h1>
                  <span>Build habits.</span>{' '}
                  <span>
                    Grow a{' '}
                    <em>
                      world.
                      <svg viewBox="0 0 300 30" preserveAspectRatio="none" aria-hidden="true">
                        <path
                          d="M5 23Q115 -4 294 13Q137 6 35 26"
                          stroke="#df9690"
                          fill="#df9690"
                          strokeWidth="4"
                          strokeLinecap="round"
                        />
                      </svg>
                    </em>
                  </span>
                </h1>
                <p className="ht-in">
                  Plan your tasks, finish focus sessions, and earn coins to build your own little island.
                </p>
                <div className="ht-actions ht-in">
                  <Link className="ht-btn" href={destination}>
                    {primary}
                    <ArrowRight size={20} />
                  </Link>
                  <a
                    href="#how-it-works"
                    className="ht-watch"
                    onClick={() => {
                      setStep(0);
                      setPlaying(!reduce);
                    }}
                  >
                    <span>
                      <Play size={14} fill="currentColor" />
                    </span>
                    How it works
                  </a>
                </div>
              </div>
              <div className="ht-art">
                <Sky />
                <div className="ht-float">
                  <Island paused={stop} reset={reset} />
                </div>
                <div className="ht-instruction" aria-hidden="true">
                  <MoveHorizontal size={18} />
                  Drag to rotate
                </div>
              </div>
            </div>
            <div className="ht-wrap ht-baseline">
              <a href="#how-it-works">
                <ArrowDown size={17} /> Scroll to explore
              </a>
              <div className="ht-utils">
                <button
                  type="button"
                  title="Reset island"
                  aria-label="Reset island"
                  onClick={() => setReset((n) => n + 1)}
                >
                  <RotateCcw size={16} />
                </button>
                <button
                  type="button"
                  aria-label={stop ? 'Play landscape animation' : 'Pause landscape animation'}
                  title={stop ? 'Play landscape animation' : 'Pause landscape animation'}
                  onClick={() => setPaused(!stop)}
                >
                  {stop ? <Play size={16} /> : <Pause size={16} />}
                </button>
              </div>
            </div>
          </section>
          <Journey playing={playing} setPlaying={setPlaying} step={step} select={setStep} />
          <Features />
          <World href={user?.onboardingCompleted ? '/marketplace' : destination} />
          <FAQ />
          <section className="ht-end">
            <Landscape prefix="ht-sunset" paused={stop} />
            <div className="ht-wrap">
              <Sprout size={41} strokeWidth={1.5} />
              <h2>
                What will you <em>grow?</em>
              </h2>
              <Link href={destination} className="ht-btn">
                {primary}
                <ArrowRight size={20} />
              </Link>
            </div>
          </section>
        </main>
        <footer className="ht-footer">
          <div className="ht-lights" aria-hidden="true">
            {[5, 14, 21, 26, 31, 36, 40, 46, 53, 58, 63, 69, 73, 80, 86, 94, 98].map((x, i) => (
              <i
                key={x}
                style={{
                  left: x + '%',
                  top: 18 + ((i * 37) % 75) + '%',
                  animationDuration: 5.3 + (i % 5) * 0.79 + 's',
                  animationDelay: -i * 1.67 + 's',
                }}
              />
            ))}
          </div>
          <div className="ht-wrap">
            <HabiterraLogo light />
            <span>© {new Date().getFullYear()} HABITERRA</span>
            <a className="ht-top" href="#home">
              Back to top <ArrowUp size={16} aria-hidden="true" />
            </a>
          </div>
        </footer>
      </div>
    </MotionConfig>
  );
}

// Styles are scoped to the landing route. Keep this template in the same module.
const landingStyles = `
.ht-page {
  --pine: #244b3c;
  --deep: #19392e;
  --milk: #fffdf9;
  --paper: #f7f1e8;
  --body: #594536;
  --rose: #ebc8c8;
  --sage: #a8b9a0;
  --line: #244b3c2b;
  --head: var(--font-fraunces), Georgia, serif;
  --bar: 90px;
  isolation: isolate;
  background: var(--paper);
  color: var(--pine);
  font-family: var(--font-jakarta), sans-serif;
}
.ht-page * {
  box-sizing: border-box;
}
.ht-page button,
.ht-page a {
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.ht-page :focus-visible {
  outline: 3px solid #b26936;
  outline-offset: 5px;
}
.ht-page ::selection {
  color: var(--deep);
  background: var(--rose);
}
.ht-page section[id] {
  scroll-margin-top: calc(var(--bar) - 2px);
}
.ht-wrap {
  width: min(88%, 1360px);
  margin-inline: auto;
  position: relative;
}
.ht-header {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  z-index: 20;
  transition:
    background 0.32s,
    box-shadow 0.32s;
}
.ht-solid {
  background: #f7f1e8ed;
  backdrop-filter: blur(18px);
  box-shadow: 0 1px 0 var(--line);
}
.ht-bar,
.ht-account,
.ht-nav,
.ht-actions,
.ht-inline,
.ht-kicker,
.ht-watch,
.ht-utils,
.ht-baseline,
.ht-baseline a,
.ht-controls,
.ht-footer .ht-wrap,
.ht-switch,
.ht-under,
.ht-under button,
.ht-example button {
  display: flex;
  align-items: center;
}
.ht-bar {
  height: var(--bar);
  justify-content: space-between;
  gap: 24px;
}
.ht-brand {
  display: flex;
  align-items: center;
}
.ht-brand a > div:first-child {
  width: 44px;
  height: 44px;
  border-radius: 15px;
}
.ht-brand a > div:last-child span:first-child {
  font-size: 19px;
  letter-spacing: -0.8px;
}
.ht-brand a > div:last-child span:last-child {
  font-size: 9px;
  letter-spacing: 1.7px;
  margin-top: 3px;
}
.ht-nav {
  gap: clamp(20px, 2.75vw, 54px);
  font-size: 14px;
  font-weight: 600;
  color: var(--body);
}
.ht-nav a,
.ht-login,
.ht-inline {
  position: relative;
}
.ht-nav a:after,
.ht-login:after,
.ht-inline:after {
  content: '';
  position: absolute;
  bottom: -5px;
  left: 0;
  right: 0;
  height: 1.5px;
  background: var(--pine);
  transform: scaleX(0);
  transform-origin: left;
  transition: transform 0.28s;
}
.ht-nav a:hover:after,
.ht-login:hover:after,
.ht-inline:hover:after {
  transform: scaleX(1);
}
.ht-account {
  gap: 28px;
  font-size: 14px;
  font-weight: 700;
}
.ht-menu,
.ht-mobile-login {
  display: none;
}
.ht-btn {
  background: var(--pine);
  color: var(--milk);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 24px;
  border-radius: 100px;
  min-height: 60px;
  padding: 0 29px;
  font-size: 16px;
  font-weight: 700;
  letter-spacing: -0.02em;
  transition:
    transform 0.25s,
    box-shadow 0.25s,
    background 0.25s;
  box-shadow: 0 5px 12px #19392e0d;
  white-space: nowrap;
}
.ht-btn:hover {
  background: var(--deep);
  transform: translateY(-3px);
  box-shadow: 0 9px 20px #19392e26;
}
.ht-btn:active {
  transform: translateY(0);
}
.ht-btn svg,
.ht-inline svg {
  transition: transform 0.28s;
}
.ht-btn:hover svg,
.ht-inline:hover svg {
  transform: translateX(4px);
}
.ht-btn.ht-small {
  min-height: 45px;
  padding: 0 21px;
  gap: 13px;
  font-size: 14px;
}
.ht-small:hover svg {
  transform: translate(3px, -3px);
}
.ht-hero {
  position: relative;
  isolation: isolate;
  overflow: clip;
  background:
    radial-gradient(ellipse at 75% 42%, #fff3d9 0%, transparent 51%),
    linear-gradient(#f7f1e8 28%, #fbf5e9 74%, #f4e6cd);
}
.ht-hero,
.ht-stage {
  min-height: clamp(745px, 100svh, 1080px);
}
.ht-stage {
  display: grid;
  grid-template-columns: 47% 53%;
  align-items: center;
  padding: calc(var(--bar) - 12px) 0 96px;
}
.ht-hills {
  position: absolute;
  width: 100%;
  height: clamp(127px, 19vh, 233px);
  bottom: -1px;
  left: 0;
  pointer-events: none;
  z-index: -1;
}
.ht-copy {
  position: relative;
  z-index: 2;
  pointer-events: none;
}
.ht-copy a {
  pointer-events: auto;
}
.ht-kicker {
  gap: 9px;
  text-transform: uppercase;
  font-size: 11px;
  line-height: 1.5;
  font-weight: 800;
  letter-spacing: 0.155em;
  color: #486853;
}
.ht-kicker svg {
  width: 21px;
  height: 21px;
}
.ht-page h1,
.ht-page h2,
.ht-page h3 {
  font-family: var(--head);
  font-weight: 600;
  text-wrap: balance;
}
.ht-page h1 {
  font-size: clamp(59px, 6.66vw, 104px);
  letter-spacing: -0.059em;
  line-height: 1.022;
  margin: 26px 0 0 -0.045em;
  position: relative;
}
.ht-page h1 > span {
  display: block;
  white-space: nowrap;
  width: max-content;
  animation: ht-rise 0.81s cubic-bezier(0.21, 0.8, 0.22, 1) both;
}
.ht-page h1 > span + span {
  animation-delay: 0.085s;
}
.ht-page h1 em,
.ht-page h2 em {
  font-style: italic;
  font-weight: 500;
  position: relative;
}
.ht-page h1 em {
  color: #457458;
}
.ht-page h1 em svg {
  position: absolute;
  left: 0;
  bottom: -0.095em;
  width: 101%;
  height: 0.265em;
  overflow: visible;
  animation: ht-ink 1s 0.48s ease both;
}
.ht-copy > p,
.ht-page .ht-section p {
  font-size: clamp(16px, 1.24vw, 20px);
  color: var(--body);
  line-height: 1.7;
  font-weight: 500;
  letter-spacing: -0.01em;
}
.ht-copy > p {
  margin: 32px 0 0;
  width: 90%;
  max-width: 25em;
  text-wrap: pretty;
}
.ht-actions {
  gap: 31px;
  margin-top: 36px;
}
.ht-watch {
  gap: 11px;
  font-size: 15px;
  font-weight: 700;
}
.ht-watch > span,
.ht-utils button,
.ht-controls button,
.ht-menu {
  border: 1px solid #244b3c66;
  width: 40px;
  height: 40px;
  border-radius: 100%;
  place-items: center;
  transition:
    background 0.26s,
    color 0.26s,
    transform 0.26s;
}
.ht-watch > span,
.ht-utils button,
.ht-controls button {
  display: grid;
}
.ht-watch svg {
  margin-left: 2px;
}
.ht-watch:hover > span,
.ht-utils button:hover,
.ht-controls button:hover {
  background: var(--pine);
  color: var(--milk);
  transform: scale(1.08);
}
.ht-in {
  animation: ht-rise 0.82s cubic-bezier(0.21, 0.8, 0.22, 1) both;
}
.ht-copy > p.ht-in {
  animation-delay: 0.16s;
}
.ht-actions.ht-in {
  animation-delay: 0.22s;
}
.ht-art {
  width: 117%;
  margin-left: -6%;
  height: clamp(510px, min(51vw, calc(100svh - 174px)), 832px);
  position: relative;
  isolation: isolate;
}
.ht-sky,
.ht-float,
.ht-island,
.ht-clouds {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
.ht-sky {
  pointer-events: none;
}
.ht-sun {
  width: 68%;
  aspect-ratio: 1;
  position: absolute;
  left: 17%;
  top: 47%;
  transform: translateY(-50%);
  border-radius: 50%;
  background: linear-gradient(164deg, #f9ddad66, #fbd7b343 50%, #fbe8bd00 78%);
}
.ht-clouds {
  overflow: visible;
}
.ht-sail,
.ht-flock {
  animation: ht-drift 14s ease-in-out infinite alternate;
}
.ht-late {
  animation-delay: -10s;
}
.ht-flock {
  animation-duration: 7s;
}
.ht-twinkle {
  animation: ht-star 3.4s infinite ease-in-out;
}
.ht-float {
  animation: ht-float 6.2s ease-in-out infinite;
  transform-origin: 50% 60%;
}
.ht-island {
  outline-offset: -32px;
  cursor: grab;
  touch-action: pan-y pinch-zoom;
  user-select: none;
  animation: ht-arrive 1.1s cubic-bezier(0.17, 0.86, 0.23, 1) both;
}
.ht-island[data-dragging='true'] {
  cursor: grabbing;
}
.ht-instruction {
  position: absolute;
  bottom: 2.25%;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 9px;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.015em;
  color: #526454;
  pointer-events: none;
  white-space: nowrap;
}
.ht-baseline {
  position: absolute;
  left: 0;
  right: 0;
  bottom: clamp(73px, 11.2vh, 130px);
  justify-content: space-between;
  pointer-events: none;
}
.ht-baseline a,
.ht-utils {
  pointer-events: auto;
}
.ht-baseline a {
  gap: 10px;
  font-size: 12px;
  font-weight: 700;
  color: #355544;
}
.ht-baseline a svg {
  animation: ht-bounce 2.3s infinite;
}
.ht-utils {
  gap: 9px;
}
.ht-utils button {
  width: 39px;
  height: 39px;
  border-color: #244b3c36;
  background: #fffdf994;
}
.ht-stop :is(.ht-sail, .ht-float, .ht-flock, .ht-twinkle, .ht-baseline a svg) {
  animation-play-state: paused;
}
@keyframes ht-float {
  0%,
  100% {
    transform: translateY(-5px);
  }
  50% {
    transform: translateY(6px);
  }
}
@keyframes ht-drift {
  from {
    transform: translate(-9px, 2px);
  }
  to {
    transform: translate(16px, -8px);
  }
}
@keyframes ht-star {
  0%,
  100% {
    opacity: 0.3;
  }
  50% {
    opacity: 1;
  }
}
@keyframes ht-bounce {
  0%,
  100% {
    transform: translateY(-3px);
  }
  50% {
    transform: translateY(2px);
  }
}
@keyframes ht-rise {
  from {
    opacity: 0;
    transform: translateY(23px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
@keyframes ht-arrive {
  from {
    opacity: 0;
    transform: translateY(32px) scale(0.925);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
@keyframes ht-ink {
  from {
    clip-path: inset(0 100% 0 0);
  }
  to {
    clip-path: inset(0);
  }
}

.ht-section {
  padding: clamp(72px, 8.2vw, 140px) 0;
}
.ht-section .ht-wrap {
  max-width: 1230px;
}
.ht-columns {
  display: grid;
  grid-template-columns: 1fr 1.05fr;
  gap: 9%;
  align-items: center;
}
.ht-page h2 {
  font-size: clamp(45px, 4.54vw, 73px);
  line-height: 1.05;
  letter-spacing: -0.055em;
  margin: 21px 0 32px;
}
.ht-page h3 {
  font-size: clamp(28px, 2.63vw, 39px);
  line-height: 1.13;
  letter-spacing: -0.038em;
  margin-bottom: 14px;
}
.ht-journey,
.ht-footer {
  background: var(--pine);
  color: var(--paper);
}
.ht-journey h2 em {
  color: var(--rose);
}
.ht-journey .ht-kicker {
  color: #cadbbf;
}
.ht-stages button,
.ht-question button {
  display: flex;
  align-items: center;
  width: 100%;
  text-align: left;
}
.ht-stages button {
  gap: 26px;
  padding: 20px 0;
  border-bottom: 1px solid #f7f1e837;
  color: #cfddcf;
  font-size: clamp(17px, 1.4vw, 23px);
  font-weight: 600;
  transition: color 0.24s;
}
.ht-stages button span:first-child {
  font-size: 12px;
  letter-spacing: 0.1em;
  opacity: 0.79;
}
.ht-stages svg {
  margin-left: auto;
  opacity: 0;
  transform: translate(-4px, 4px);
  transition:
    opacity 0.2s,
    transform 0.2s;
}
.ht-stages button:hover,
.ht-stages button[aria-pressed='true'] {
  color: #fff;
}
.ht-stages button[aria-pressed='true'] {
  border-color: var(--rose);
}
.ht-stages button[aria-pressed='true'] svg {
  color: var(--rose);
  opacity: 1;
  transform: none;
}
.ht-player {
  border-radius: 34px;
  background: var(--paper);
  color: var(--pine);
  padding: clamp(22px, 3vw, 50px);
  box-shadow: 0 18px 60px -30px #0e291f;
}
.ht-demo {
  height: clamp(230px, 20vw, 300px);
  position: relative;
  isolation: isolate;
  display: grid;
  place-items: center;
  margin-bottom: 16px;
}
.ht-demo:before {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: 24px;
  background-image: radial-gradient(#244b3c35 1px, transparent 1.35px);
  background-size: 18px 18px;
  mask-image: radial-gradient(ellipse, #000 5%, transparent 76%);
  z-index: -1;
}
.ht-demo-inner {
  display: grid;
  place-items: center;
  width: 100%;
  height: 100%;
}
.ht-paper,
.ht-clock,
.ht-example {
  background: var(--milk);
  border: 1px solid #59453617;
  box-shadow: 0 14px 36px #5945360f;
}
.ht-paper {
  width: min(93%, 337px);
  border-radius: 20px;
  transform: rotate(-4deg);
  padding: 22px 24px;
  color: var(--body);
}
.ht-paper > div {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 14px;
  letter-spacing: -0.02em;
  font-weight: 600;
  padding: 9px 0;
}
.ht-paper > div:first-child {
  color: var(--pine);
  font-family: var(--head);
  font-weight: 600;
  font-size: 24px;
  border-bottom: 1px solid var(--line);
  margin-bottom: 6px;
}
.ht-paper span {
  width: 19px;
  height: 19px;
  border: 1px solid #718b7c;
  border-radius: 6px;
  display: grid;
  place-items: center;
}
.ht-paper > div:nth-child(2) span {
  background: var(--pine);
  color: white;
}
.ht-clock,
.ht-coins > div {
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 100%;
  position: relative;
}
.ht-clock {
  width: 213px;
  height: 213px;
  flex-direction: column;
  font-size: 13px;
  font-weight: 600;
  gap: 3px;
}
.ht-clock svg:first-child {
  position: absolute;
  inset: 7px;
  transform: rotate(-90deg);
}
.ht-clock strong {
  font: 600 50px var(--head);
  letter-spacing: -0.055em;
}
.ht-coins,
.ht-village {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
}
.ht-coins > div {
  width: min(34%, 128px);
  aspect-ratio: 1;
  background: #f7bd54;
  border: 7px solid #ffdc83;
  box-shadow:
    inset 0 0 0 3px #d88b34,
    0 6px 0 #bc722e,
    0 18px 20px #88550124;
  color: #a8601f;
}
.ht-coins > div:nth-child(2) {
  margin: -16% -7% 0;
  z-index: 1;
}
.ht-coins svg {
  width: 44%;
  height: 44%;
}
.ht-village > div {
  width: 26%;
  aspect-ratio: 0.8;
}
.ht-village > div:nth-child(2) {
  width: 43%;
  height: auto;
}
.ht-village {
  align-items: end;
}
.ht-sprite {
  display: block;
  width: 100%;
  height: 100%;
  background-size: contain;
  background-position: center bottom;
  background-repeat: no-repeat;
  image-rendering: pixelated;
}
.ht-description {
  min-height: 145px;
}
.ht-page .ht-description p,
.ht-page .ht-question p {
  font-size: 16px;
}
.ht-controls {
  gap: 10px;
  margin-top: 21px;
}
.ht-controls button {
  width: 37px;
  height: 37px;
  border: 1px solid var(--line);
}
.ht-controls button:first-child {
  color: var(--milk);
  background: var(--pine);
}
.ht-track {
  flex: 1;
  display: flex;
  gap: 5px;
  margin: 0 10px;
}
.ht-track > span {
  flex: 1;
  height: 4px;
  border-radius: 16px;
  overflow: hidden;
  background: #dedbca;
}
.ht-track b {
  display: block;
  height: 100%;
  background: var(--pine);
}
.ht-fill {
  animation: ht-progress 4s linear both;
}
@keyframes ht-progress {
  to {
    width: 100%;
  }
}
.ht-features,
.ht-faq {
  background: var(--milk);
}
.ht-features > .ht-wrap > .ht-kicker,
.ht-switch {
  justify-content: center;
}
.ht-features h2 {
  text-align: center;
}
.ht-switch {
  gap: 14px;
  flex-wrap: wrap;
}
.ht-switch button,
.ht-inline,
.ht-example button,
.ht-under button {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  font-size: 14px;
  font-weight: 700;
}
.ht-switch button {
  padding: 13px 22px;
  border-radius: 36px;
  border: 1px solid var(--line);
  transition: background 0.2s;
}
.ht-switch button:hover,
.ht-items button:hover {
  background: #e5ebdc;
}
.ht-switch button[aria-pressed='true'],
.ht-items button[aria-pressed='true'] {
  background: var(--pine);
  color: var(--milk);
}
.ht-tool {
  display: grid;
  grid-template-columns: 1fr 1fr;
  align-items: center;
  gap: 8%;
  padding: 6% 8%;
  background: #e6ecde;
  border-radius: 34px;
  margin-top: 46px;
  min-height: 355px;
}
.ht-tool:has(.ht-example button) {
  background: #f3dedc;
}
.ht-example {
  padding: 32px;
  border-radius: 22px;
  transform: rotate(2deg);
}
.ht-example .ht-kicker {
  font-size: 10px;
}
.ht-example p {
  margin-top: 14px;
}
.ht-example button {
  margin-top: 20px;
}
.ht-items {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
  margin: 28px 0;
  max-width: 400px;
}
.ht-items button {
  background: var(--milk);
  padding: 12px 4px;
  border: 1px solid var(--line);
  border-radius: 15px;
  font-size: 12px;
  display: grid;
  justify-items: center;
  align-content: end;
  gap: 6px;
  font-weight: 700;
  transition: background 0.23s;
}
.ht-items .ht-sprite,
.ht-items svg {
  height: 38px;
  width: 38px;
  transition: transform 0.22s;
}
.ht-items button:hover .ht-sprite {
  transform: translateY(-4px);
}
.ht-grid {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  padding: 4%;
  border-radius: 28px;
  background: #a6ca72 url(/assets/world/terrain/grass-0.png) 0 0/10%;
  image-rendering: pixelated;
  box-shadow:
    0 7px 0 #729551,
    0 15px 0 #b48858,
    0 32px 38px -18px #59453653;
  transform: perspective(900px) rotateX(10deg);
}
.ht-grid button {
  aspect-ratio: 1.1;
  position: relative;
  border: 1px dashed #fffdf96b;
  border-radius: 5px;
}
.ht-grid button:hover,
.ht-grid button:focus-visible {
  background: #fffdf951;
}
.ht-grid button > span {
  display: block;
  position: absolute;
  left: 0;
  bottom: 6%;
  height: 115%;
  width: 100%;
  transform-origin: 50% 100%;
  pointer-events: none;
}
.ht-under {
  margin-top: 43px;
  justify-content: space-between;
  font-size: 12px;
  font-weight: 600;
}
.ht-under button {
  padding: 10px 0;
}
.ht-faq .ht-columns {
  align-items: start;
  grid-template-columns: 0.78fr 1.22fr;
}
.ht-question {
  border-bottom: 1px solid var(--line);
}
.ht-question:first-child {
  border-top: 1px solid var(--line);
}
.ht-question button {
  justify-content: space-between;
  padding: 24px 0;
  font-size: clamp(16px, 1.3vw, 20px);
  font-weight: 700;
  gap: 20px;
  letter-spacing: -0.025em;
}
.ht-question svg {
  flex-shrink: 0;
  transition: transform 0.32s;
}
.ht-question button[aria-expanded='true'] svg {
  transform: rotate(45deg);
}
.ht-question > div {
  display: grid;
  grid-template-rows: 0fr;
  transition: grid-template-rows 0.32s ease;
}
.ht-question > div[aria-hidden='false'] {
  grid-template-rows: 1fr;
}
.ht-question > div > div {
  overflow: hidden;
}
.ht-question p {
  padding: 0 36px 29px 0;
}
.ht-end {
  text-align: center;
  position: relative;
  isolation: isolate;
  overflow: hidden;
  padding: 95px 0 156px;
}
.ht-end svg {
  margin-inline: auto;
}
.ht-end h2 {
  font-size: clamp(50px, 6vw, 96px);
}
.ht-end .ht-hills {
  height: 175px;
}
/* A few amber lights in the clearing drift independently of the footer links. */
.ht-footer {
  position: relative;
  isolation: isolate;
  overflow: hidden;
}
.ht-lights {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: -1;
}
.ht-lights i {
  position: absolute;
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: #ffe3a4;
  box-shadow: 0 0 5px 1px #ffdd86a6, 0 0 15px 4px #ffe59752;
  opacity: .35;
  animation: ht-firefly 6s ease-in-out infinite both;
}
.ht-lights i:nth-child(3n) {
  width: 2px;
  height: 2px;
  background: #fffdf9;
}
@keyframes ht-firefly {
  0%, 100% { transform: translate(-10px, 10px); opacity: 0; }
  24% { transform: translate(0, -3px); opacity:.8; }
  41% { transform: translate(9px, -13px); opacity:.28; }
  68% { transform: translate(22px, -7px); opacity:.9; }
  90% { transform: translate(27px, -20px); opacity:0; }
}
.ht-end .ht-wrap > svg {
  transform-origin: 50% 95%;
  animation: ht-sprout-breeze 4.8s ease-in-out infinite;
}
@keyframes ht-sprout-breeze {
  0%,100% { transform: rotate(-4deg); }
  33% { transform: rotate(7deg); }
  51% { transform: rotate(1deg); }
  72% { transform: rotate(5deg); }
}
.ht-footer .ht-top {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  padding: 10px 0;
}
.ht-top svg {
  animation: ht-bounce 2.3s ease-in-out infinite;
}
.ht-stop :is(.ht-lights i, .ht-end .ht-wrap > svg, .ht-top svg) {
  animation-play-state: paused;
}
.ht-footer .ht-wrap {
  justify-content: space-between;
  padding: 36px 0;
  gap: 16px;
  font-size: 13px;
  font-weight: 600;
}

@media (min-width: 901px) and (max-width: 1100px) {
  .ht-wrap {
    width: 91%;
  }
  .ht-nav {
    gap: 19px;
    font-size: 13px;
  }
  .ht-account {
    gap: 16px;
  }
  .ht-actions {
    gap: 19px;
  }
  .ht-btn:not(.ht-small) {
    min-height: 53px;
    padding: 0 22px;
    gap: 14px;
  }
  .ht-page h1 {
    font-size: 6.8vw;
  }
  .ht-copy > p {
    width: 94%;
  }
  .ht-kicker {
    font-size: 10px;
  }
  .ht-columns {
    gap: 6%;
  }
  .ht-tool {
    padding: 6%;
  }
}
@media (max-width: 900px) {
  .ht-page {
    --bar: 74px;
  }
  .ht-wrap {
    width: 89%;
  }
  .ht-nav,
  .ht-login {
    display: none;
  }
  .ht-nav.ht-show {
    display: grid;
    position: absolute;
    top: 100%;
    left: -7%;
    width: 114%;
    gap: 0;
    padding: 12px 7% 24px;
    background: var(--paper);
    box-shadow: 0 18px 24px #244b3c13;
  }
  .ht-nav a {
    padding: 15px 0;
    border-top: 1px solid var(--line);
  }
  .ht-mobile-login {
    display: block;
  }
  .ht-menu {
    display: grid;
    background: transparent;
    border: 0;
  }
  .ht-account {
    gap: 12px;
  }
  .ht-bar {
    gap: 8px;
  }
  .ht-hero,
  .ht-stage {
    min-height: auto;
  }
  .ht-stage {
    display: flex;
    flex-direction: column;
    padding: calc(var(--bar) + 53px) 0 100px;
    gap: 4px;
  }
  .ht-copy {
    text-align: center;
    max-width: 100%;
  }
  .ht-page h1 {
    font-size: clamp(54px, 10.4vw, 84px);
    margin: 19px 0 0;
  }
  .ht-page h1 > span {
    margin-inline: auto;
  }
  .ht-copy > p {
    max-width: 450px;
    width: 98%;
    margin: 27px auto 0;
  }
  .ht-kicker,
  .ht-actions {
    justify-content: center;
  }
  .ht-actions {
    margin-top: 27px;
  }
  .ht-art {
    width: min(108%, 650px);
    height: auto;
    aspect-ratio: 1.17;
    margin: 0;
  }
  .ht-baseline {
    bottom: 43px;
  }
  .ht-hills {
    height: 124px;
    min-width: 0;
    left: 50%;
    transform: translateX(-50%);
  }
  .ht-columns,
  .ht-faq .ht-columns,
  .ht-tool {
    grid-template-columns: 1fr;
    gap: 42px;
  }
  .ht-section .ht-wrap {
    width: min(88%, 610px);
  }
  .ht-section h2 {
    text-align: center;
    margin-bottom: 26px;
  }
  .ht-section .ht-example .ht-kicker {
    justify-content: flex-start;
  }
  .ht-section .ht-description {
    min-height: 118px;
  }
  .ht-tool {
    padding: 40px 32px;
    gap: 25px;
  }
  .ht-switch {
    gap: 8px;
  }
  .ht-switch button {
    font-size: 13px;
    padding: 12px 15px;
  }
  .ht-world .ht-columns > div:first-child {
    text-align: center;
  }
  .ht-items {
    margin-inline: auto;
  }
  .ht-faq .ht-columns {
    gap: 12px;
  }
  .ht-end .ht-hills {
    height: 112px;
  }
}
@media (max-width: 560px) {
  .ht-page {
    --bar: 68px;
  }
  .ht-wrap {
    width: 90%;
  }
  .ht-account {
    gap: 5px;
  }
  .ht-brand a > div:first-child {
    width: 36px;
    height: 36px;
    border-radius: 12px;
  }
  .ht-brand a > div:last-child span:first-child {
    font-size: 15px;
  }
  .ht-brand a > div:last-child span:last-child {
    display: none;
  }
  .ht-brand a {
    gap: 7px;
  }
  .ht-btn.ht-small {
    font-size: 12px;
    min-height: 37px;
    padding: 0 14px;
    gap: 6px;
  }
  .ht-btn.ht-small svg {
    width: 14px;
  }
  .ht-menu {
    width: 33px;
  }
  .ht-stage {
    padding-top: calc(var(--bar) + 36px);
    padding-bottom: 89px;
    gap: 9px;
  }
  .ht-page h1 {
    font-size: 13.22vw;
    letter-spacing: -0.053em;
    line-height: 1.04;
  }
  .ht-copy .ht-kicker {
    font-size: 9px;
    letter-spacing: 0.135em;
    gap: 6px;
  }
  .ht-copy .ht-kicker svg {
    width: 17px;
    height: 17px;
  }
  .ht-copy > p {
    font-size: 15px;
    max-width: 349px;
    line-height: 1.64;
    margin-top: 22px;
  }
  .ht-actions {
    gap: 20px;
    margin-top: 24px;
  }
  .ht-btn {
    font-size: 14px;
    gap: 12px;
    padding: 0 19px;
    min-height: 50px;
  }
  .ht-btn svg {
    width: 17px;
  }
  .ht-watch {
    font-size: 13px;
    gap: 7px;
  }
  .ht-watch > span {
    width: 32px;
    height: 32px;
  }
  .ht-watch svg {
    width: 11px;
  }
  .ht-art {
    aspect-ratio: 1.1;
    width: 111%;
  }
  .ht-instruction {
    font-size: 11px;
    bottom: 0;
  }
  .ht-baseline {
    bottom: 38px;
  }
  .ht-utils button {
    background: #fffdf9e3;
    width: 36px;
    height: 36px;
  }
  .ht-baseline a {
    text-shadow: 0 0 5px var(--paper),0 0 10px var(--paper);
    font-size: 11px;
    gap: 6px;
    color: var(--deep);
  }
  .ht-hills {
    min-width: 0;
    height: 88px;
  }
  .ht-page h2 {
    font-size: clamp(35px, 9.5vw, 50px);
  }
  .ht-page h3 {
    font-size: 27px;
  }
  .ht-stages button {
    padding: 16px 0;
    font-size: 16px;
  }
  .ht-demo {
    height: 213px;
  }
  .ht-paper {
    padding: 11px 15px;
    width: 98%;
  }
  .ht-paper > div {
    font-size: 12px;
  }
  .ht-page .ht-section p {
    font-size: 15px;
  }
  .ht-player,
  .ht-tool {
    border-radius: 24px;
    padding: 22px;
  }
  .ht-description {
    padding-top: 9px;
  }
  .ht-switch button {
    flex-direction: column;
    gap: 7px;
    padding: 12px 6px;
    border-radius: 15px;
    flex: 1;
    white-space: nowrap;
    font-size: 11px;
  }
  .ht-example {
    padding: 20px;
  }
  .ht-tool {
    margin-top: 25px;
  }
  .ht-under {
    font-size: 11px;
    margin-top: 28px;
  }
  .ht-footer .ht-wrap {
    flex-wrap: wrap;
    justify-content: center;
    gap: 22px;
  }
  .ht-footer .ht-wrap > span {
    order: 3;
    width: 100%;
    text-align: center;
  }
}
@media (max-width: 369px) {
  .ht-btn.ht-small svg,
  .ht-watch > span {
    display: none;
  }
  .ht-btn.ht-small {
    padding-inline: 10px;
  }
  .ht-actions {
    gap: 14px;
  }
  .ht-btn {
    font-size: 13px;
    gap: 9px;
    padding: 0 15px;
  }
  .ht-copy > p {
    font-size: 14px;
  }
  .ht-watch {
    font-size: 12px;
  }
  .ht-controls {
    gap: 6px;
  }
  .ht-switch {
    gap: 4px;
  }
  .ht-switch button {
    font-size: 10px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .ht-page * {
    animation: none !important;
    transition: none !important;
  }
  html:has(.ht-page) {
    scroll-behavior: auto;
  }
}
`;
