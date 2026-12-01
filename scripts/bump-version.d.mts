export function parse(v: string): [number, number, number];
export function bump(v: string, kind: string): string;
export function buildNumber(v: string): number;
export function syncGradle(src: string, version: string, build: number): string;
export function syncPbxproj(src: string, version: string, build: number): string;
