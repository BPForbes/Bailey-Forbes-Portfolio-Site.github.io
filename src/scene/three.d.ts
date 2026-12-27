/**
 * The part of three.js the scene uses. The library ships no types, and its types
 * are a package of their own; this is all that is needed of them.
 */
declare module "three" {
  export class Vector3 {
    constructor(x?: number, y?: number, z?: number);
    x: number; y: number; z: number;
    set(x: number, y: number, z: number): this;
    copy(from: Vector3): this;
    lerp(to: Vector3, part: number): this;
    project(camera: Camera): this;
    fromArray(from: ArrayLike<number>): this;
  }
  export class Quaternion { copy(from: Quaternion): this; setFromUnitVectors(from: Vector3, to: Vector3): this }
  export class Matrix4 { compose(at: Vector3, turn: Quaternion, scale: Vector3): this }
  export class Color {
    constructor(color?: number | string);
    r: number; g: number; b: number;
    set(color: number | string): this;
    lerp(to: Color, part: number): this;
    clone(): Color;
    copy(from: Color): this;
  }
  export class Object3D {
    position: Vector3;
    rotation: { x: number; y: number; z: number; order: string; set(x: number, y: number, z: number, order?: string): void };
    quaternion: Quaternion;
    scale: Vector3 & { setScalar(by: number): void };
    visible: boolean;
    renderOrder: number;
    frustumCulled: boolean;
    children: Object3D[];
    up: Vector3;
    add(...parts: Object3D[]): this;
    lookAt(x: number | Vector3, y?: number, z?: number): void;
    traverse(each: (one: Object3D) => void): void;
  }
  export class Group extends Object3D {}
  export class Scene extends Object3D { background: Color | null }
  export class Camera extends Object3D {}
  export class PerspectiveCamera extends Camera {
    constructor(fov?: number, aspect?: number, near?: number, far?: number);
    fov: number; aspect: number;
    updateProjectionMatrix(): void;
    setViewOffset(fullWidth: number, fullHeight: number, x: number, y: number, width: number, height: number): void;
  }
  export class BufferAttribute { constructor(array: ArrayLike<number>, size: number); array: Float32Array; needsUpdate: boolean }
  export class BufferGeometry {
    setAttribute(name: string, attribute: BufferAttribute): this;
    getAttribute(name: string): BufferAttribute;
    setIndex(index: BufferAttribute | number[]): this;
    computeVertexNormals(): void;
    translate(x: number, y: number, z: number): this;
    rotateX(by: number): this;
    rotateZ(by: number): this;
    scale(x: number, y: number, z: number): this;
    dispose(): void;
  }
  export class BoxGeometry extends BufferGeometry { constructor(w?: number, h?: number, d?: number) }
  export class SphereGeometry extends BufferGeometry { constructor(r?: number, across?: number, down?: number, ...rest: number[]) }
  export class IcosahedronGeometry extends BufferGeometry { constructor(r?: number, detail?: number) }
  export class CylinderGeometry extends BufferGeometry { constructor(top?: number, bottom?: number, height?: number, across?: number, down?: number, open?: boolean) }
  export class ConeGeometry extends BufferGeometry { constructor(r?: number, height?: number, across?: number) }
  export class TorusGeometry extends BufferGeometry { constructor(r?: number, tube?: number, round?: number, across?: number) }
  export class LatheGeometry extends BufferGeometry { constructor(points: Vector2[], across?: number) }
  export class Vector2 { constructor(x?: number, y?: number) }
  export class Material { opacity: number; transparent: boolean; dispose(): void }
  export interface Look {
    color?: number | string; vertexColors?: boolean; flatShading?: boolean; transparent?: boolean; opacity?: number;
    depthWrite?: boolean; side?: number; blending?: number; size?: number; sizeAttenuation?: boolean; emissive?: number | string;
    emissiveIntensity?: number;
  }
  export class MeshLambertMaterial extends Material { constructor(look?: Look); color: Color; emissive: Color }
  export class MeshBasicMaterial extends Material { constructor(look?: Look); color: Color }
  export class LineBasicMaterial extends Material { constructor(look?: Look); color: Color }
  export class ShaderMaterial extends Material {
    constructor(look: Look & { uniforms?: Record<string, { value: unknown }>; vertexShader: string; fragmentShader: string });
    uniforms: Record<string, { value: unknown }>;
  }
  export class Mesh extends Object3D { constructor(shape?: BufferGeometry, material?: Material); geometry: BufferGeometry; material: Material }
  export class InstancedMesh extends Mesh {
    constructor(shape: BufferGeometry, material: Material, count: number);
    setMatrixAt(index: number, matrix: Matrix4): void;
    setColorAt(index: number, color: Color): void;
    instanceMatrix: BufferAttribute;
    instanceColor: BufferAttribute | null;
  }
  export class Points extends Object3D { constructor(shape: BufferGeometry, material: Material) }
  export class LineSegments extends Object3D { constructor(shape: BufferGeometry, material: Material); geometry: BufferGeometry; material: Material }
  export class DirectionalLight extends Object3D { constructor(color?: number, strength?: number) }
  export class AmbientLight extends Object3D { constructor(color?: number, strength?: number) }
  export class WebGLRenderer {
    constructor(options: { canvas: HTMLCanvasElement; antialias?: boolean; powerPreference?: string });
    setPixelRatio(ratio: number): void;
    setSize(width: number, height: number, style?: boolean): void;
    render(scene: Scene, camera: Camera): void;
    compile(scene: Scene, camera: Camera): void;
    info: { render: { calls: number; triangles: number } };
    dispose(): void;
  }
  export const BackSide: number;
  export const DoubleSide: number;
  export const AdditiveBlending: number;
}
