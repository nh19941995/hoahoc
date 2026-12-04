export const avatars=[
 {id:'default',name:'Người học',price:0,detail:'Khởi đầu hành trình'},
 {id:'sprout',name:'Mầm tri thức',price:50,detail:'Sắc ngọc trong trẻo · vòng quỹ đạo'},
 {id:'nebula',name:'Cú tinh vân',price:100,detail:'Ánh sao tím · đôi cánh pha lê'},
 {id:'phoenix',name:'Phượng hoàng',price:1000,detail:'Cánh lửa nhiều tầng · hào quang vàng'},
 {id:'dragon',name:'Long vương ngân hà',price:5000,detail:'Vảy ngọc tinh xảo · vương miện sao · vòng thiên hà'}
];
export function avatarMarkup(id,size=48){const a=avatars.find(a=>a.id===id)||avatars[0];return `<img class="game-avatar" src="avatars/${a.id}.svg" width="${size}" height="${size}" alt="${a.name}">`;}
