export const avatars=[
 {id:'default',name:'Trứng lửa',price:0,detail:'Ngủ yên trong tổ than hồng'},
 {id:'sprout',name:'Phượng mới nở',price:50,detail:'Phá vỏ chào ngày học đầu tiên'},
 {id:'nebula',name:'Phượng non',price:100,detail:'Đủ lông đủ cánh · tập bay'},
 {id:'phoenix',name:'Phượng hoàng',price:1000,detail:'Trưởng thành · bờm lửa rực rỡ'},
 {id:'dragon',name:'Phượng hoàng tái sinh',price:5000,detail:'Vươn cánh từ tro tàn · viền vàng'}
];
export const avatarFrames=[
 {id:'none',name:'Không viền'},
 {id:'lua',name:'Lửa'},
 {id:'huong-duong',name:'Hướng dương'},
 {id:'mat-troi',name:'Mặt trời'},
 {id:'lua-den',name:'Lửa đen'}
];
export function avatarMarkup(id,size=48,frame='none'){
 const a=avatars.find(item=>item.id===id)||avatars[0];
 const ring=avatarFrames.find(item=>item.id===frame&&item.id!=='none');
 const face=`avatars/${a.id}.svg`;
 const layer=ring?` data-frame="${ring.id}"`:'';
 const style=`--avatar-base:${size}px`+(ring?`;--avatar-frame:url('avatars/frame-${ring.id}.svg')`:'');
 return `<img class="game-avatar" src="${face}"${layer} style="${style}" width="${size}" height="${size}" alt="${a.name}${ring?', viền '+ring.name:''}">`;
}
