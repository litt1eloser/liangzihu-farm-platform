// First/last pixel centres, WGS84. Heights in metres relative to EGM2008.
const west=114.59666666666666,north=30.27777777777778;
export const bounds:[number,number,number,number]=[west,north-140/3600,west+160/3600,north];
export const imageBounds:[number,number,number,number]=bounds.map((v,i)=>v+(i<2?-1:1)*(i%2?140:160)/(864*3600)) as typeof bounds;
export const imagery='/liangzihu/sentinel.png',relief='/liangzihu/relief.png';
const clamp=(v:number,max:number)=>Math.max(0,Math.min(v,max));
// Capped cubic interpolation preserves the range of each interval.
function cubic(a:number,b:number,c:number,d:number,t:number){
 const value=b+.5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*(b-c)+d-a)));
 return Math.min(Math.max(b,c),Math.max(Math.min(b,c),value));
}
export function height(z:number[],lon:number,lat:number){
 const x=(lon-west)*3600,y=(north-lat)*3600;
 if(x<-.00001||x>160.00001||y<-.00001||y>140.00001)return null;
 const u=Math.floor(x),v=Math.floor(y);
 function row(j:number){
  const k=clamp(j,140)*161;
  return cubic(z[k+clamp(u-1,160)],z[k+clamp(u,160)],z[k+clamp(u+1,160)],z[k+clamp(u+2,160)],x-u);
 }
 return cubic(row(v-1),row(v),row(v+1),row(v+2),y-v);
}
// One separable low-pass pass for display only. Original heights stay intact.
export function displayGrid(z:number[]){
 const smooth=(a:number[],stride:number,width:number)=>a.map((v,i)=>{
  const k=Math.floor(i/stride)%width;
  return k===0||k===width-1?v:.2*a[i-stride]+.6*v+.2*a[i+stride];
 });
 return smooth(smooth(z,1,161),161,141);
}
export function terrain(C:typeof import('cesium'),z:number[]){
 if(z.length!==161*141||!z.every(Number.isFinite))throw Error('地表格网不完整');
 const surface=displayGrid(z);
 const size=65,scheme=new C.GeographicTilingScheme();
 return new C.CustomHeightmapTerrainProvider({width:size,height:size,tilingScheme:scheme,
  callback(x,y,level){
   const r=scheme.tileXYToRectangle(x,y,level),grid=new Float32Array(size*size);
   const left=C.Math.toDegrees(r.west),top=C.Math.toDegrees(r.north);
   const dx=C.Math.toDegrees(r.width)/(size-1),dy=C.Math.toDegrees(r.height)/(size-1);
   // Outside this small local patch use the reference ellipsoid. Blend only outside the survey.
   for(let j=0;j<size;j++){
    const lat=top-j*dy;
    if(lat<bounds[1]-.003||lat>north+.003)continue;
    for(let i=0;i<size;i++){
     const lon=left+i*dx;
     const a=west+clamp(lon-west,bounds[2]-west),b=north-clamp(north-lat,north-bounds[1]);
     const w=1-Math.max(Math.abs(lon-a),Math.abs(lat-b))/.003;
     if(w>0)grid[j*size+i]=(height(surface,a,b)??0)*w;
    }
   }
   return grid;
  }
 });
}
