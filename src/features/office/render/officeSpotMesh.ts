/**
 * 책상 하나에 걸린 것 — 모니터 낙서 · 쪽지 · 휴가 팻말 — 을 그 책상의 묶음 안에 짓는다. 책상 위의 소품(render/officeDeskItemMesh.ts)과 같은
 * 묶음이라, 책상을 돌려 놓았든 꾸미는 중에 끌든 함께 간다. 자리는 domain/officeFurniture.ts 의 officeScreenSpots · OFFICE_SCREEN_FACE_Z 로 잡는다.
 */
import type { Group } from 'three';
import type { OfficeDeskTop } from './OfficeScene.ts';
import type { OfficeFurnitureKit } from './officeFurnitureMesh.ts';

/** 책상 하나에 걸린 것(낙서 · 쪽지 · 휴가 팻말)을 그 책상의 묶음 안에 짓는다. 좌표는 책상의 템플릿 좌표다. */
export function buildOfficeSpot(_kit: OfficeFurnitureKit, _parent: Group, _top: OfficeDeskTop): void { /* 조각 ② */ }
