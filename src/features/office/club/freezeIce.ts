import { BoxGeometry, EdgesGeometry, Group, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial } from 'three';

/** 카메라가 돌아가도 발밑 그림자와 함께 움직이는 반투명 얼음. 자원은 한 판 동안 공유한다. */
export class FreezeIce {
  private block = new BoxGeometry(0.91, 1.54, 0.91);
  private edge = new EdgesGeometry(this.block);
  private surface = new MeshBasicMaterial({color: 0x7beaff, transparent:true, opacity:0.37, depthWrite:false});
  private line = new LineBasicMaterial({color:0xabf5ff, transparent:true, opacity:0.92, depthWrite:false});
  private blocks = new Map<number, Group>();
  show(parent:Group, index:number, frozen:boolean, x:number, z:number, lift:number, roll:number) {
    let item = this.blocks.get(index);
    if (frozen && !item) {
      item = new Group();
      item.add(new Mesh(this.block, this.surface), new LineSegments(this.edge, this.line));
      parent.add(item); this.blocks.set(index, item);
    }
    if (!item) return;
    item.visible = frozen;
    item.position.set(x, lift + 0.795, z);
    item.rotation.z = roll;
  }
  dispose() {
    for (const block of this.blocks.values()) block.removeFromParent();
    this.blocks.clear();
    this.line.dispose(); this.surface.dispose(); this.block.dispose(); this.edge.dispose();
  }
}
