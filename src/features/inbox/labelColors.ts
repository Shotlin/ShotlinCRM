// WhatsApp's 20 Business label colours, in the phone's own order.
export const LABEL_COLORS = ['#ff7a5c','#3ea8e8','#f2b600','#c97fe0','#7f9aa8','#3cb89e','#ff7fff','#b89200','#5a6cc4','#a9bf1d','#00b5c7','#f08f94','#6fb48a','#e63c3c','#0089d6','#5ec10f','#f59a00','#6cc7e8','#7a88f0','#7a4fc2'];
export const labelColor = (color: number) => LABEL_COLORS[color % LABEL_COLORS.length];
