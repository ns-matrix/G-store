"""Create Giftoori production print files from the approved artwork, not the mockup."""
from pathlib import Path
from tempfile import TemporaryDirectory
import subprocess
from reportlab.pdfgen import canvas
from reportlab.lib.colors import HexColor
from reportlab.lib.units import mm
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.graphics.barcode.qr import QrCodeWidget
from reportlab.graphics.shapes import Drawing
from reportlab.graphics import renderPDF

ROOT=Path(__file__).resolve().parents[1]
BRAND=ROOT/'assets/brand/kit'
WINE=HexColor('#782E42'); IVORY=HexColor('#FAF5EB'); GOLD=HexColor('#C5A46D'); BLACK=HexColor('#292321'); BLUSH=HexColor('#E7C2C6')
STORE='g-store-bice.vercel.app'
for name,fn in [('GSerif','giftoori-serif.ttf'),('GSans','giftoori-sans.ttf'),('GSansBold','giftoori-sans-bold.ttf')]:
    pdfmetrics.registerFont(TTFont(name,str(ROOT/'assets/fonts'/fn)))
_temp=TemporaryDirectory(prefix='giftoori-print-')
def print_image(name):
    dst=Path(_temp.name)/name
    subprocess.run(['magick',str(BRAND/name),'-resize','650x650',str(dst)],check=True)
    return ImageReader(str(dst))
mark=print_image('giftoori-logo-full.png')
gold_mark=print_image('giftoori-mono-gold.png')
burgundy_mark=print_image('giftoori-mono-burgundy.png')
def box(c,x,y,w,h,color):
    c.setFillColor(color); c.rect(x*mm,y*mm,w*mm,h*mm,fill=1,stroke=0)
def frame(c,x,y,w,h,color=GOLD):
    c.setStrokeColor(color); c.setLineWidth(.45); c.rect(x*mm,y*mm,w*mm,h*mm,fill=0,stroke=1)
def text(c,v,x,y,size=10,font='GSans',color=BLACK,center=True):
    c.setFillColor(color); c.setFont(font,size); (c.drawCentredString if center else c.drawString)(x*mm,y*mm,v)
def logo(c,x,y,size,im=mark):
    c.drawImage(im,(x-size/2)*mm,y*mm,size*mm,size*mm,mask='auto')
def word(c,x,y,size=18,color=WINE):
    text(c,'GIFTOORI',x,y,size,'GSerif',color)
def rule(c,x1,y,x2,color=GOLD):
    c.setStrokeColor(color);c.setLineWidth(.5);c.line(x1*mm,y*mm,x2*mm,y*mm)
def qr(c,x,y,size):
    widget=QrCodeWidget('https://'+STORE+'/')
    x0,y0,x1,y1=widget.getBounds(); f=size*mm/(x1-x0)
    d=Drawing(size*mm,size*mm,transform=[f,0,0,f,-x0*f,-y0*f]);d.add(widget)
    renderPDF.draw(d,c,x*mm,y*mm)
def press(name,w,h):
    c=canvas.Canvas(str(BRAND/name),pagesize=((w+6)*mm,(h+6)*mm),pageCompression=1)
    c.setTitle('Giftoori - '+name.replace('-',' ').replace('.pdf',''))
    c.setCreator('Giftoori Brand Studio')
    c.setTrimBox((3*mm,3*mm,(w+3)*mm,(h+3)*mm));c.setBleedBox((0,0,(w+6)*mm,(h+6)*mm))
    return c
# Business card: 85 x 55 mm + 3 mm bleed, fronts/backs on own pages.
c=press('business-card-print.pdf',85,55)
box(c,0,0,91,61,WINE);frame(c,6,6,79,49)
logo(c,45.5,24,27,gold_mark);word(c,45.5,16,20,IVORY)
text(c,'PERSONALISED GIFTING',45.5,10,7.3,'GSansBold',IVORY);c.showPage()
box(c,0,0,91,61,IVORY);frame(c,6,6,79,49)
logo(c,16,37,17);text(c,'GIFTOORI',28,44,15,'GSerif',WINE,False)
text(c,'Make every gift a little more you.',11,34,8.7,'GSans',BLACK,False)
rule(c,11,30,80);text(c,'Explore the gift studio',11,24,9,'GSansBold',WINE,False)
text(c,STORE,11,16,7.4,'GSans',BLACK,False)
qr(c,61,10,20);c.showPage();c.save()
# A6 thank-you card: 105 x 148mm + 3mm bleed.
c=press('thank-you-card-print.pdf',105,148)
box(c,0,0,111,154,IVORY);frame(c,7,7,97,140)
logo(c,55.5,96,43);word(c,55.5,88,21)
rule(c,36,80,75);text(c,'Thank you.',55.5,60,37,'GSerif',WINE)
text(c,'For making us part of your special moment.',55.5,46,10.3)
text(c,'Thoughtfully made. Beautifully gifted.',55.5,19,9,'GSans',WINE);c.showPage()
box(c,0,0,111,154,IVORY);frame(c,7,7,97,140)
logo(c,55.5,116,20);word(c,55.5,108,17)
text(c,'A little note for you',55.5,94,21,'GSerif',WINE)
for y in [80,66,52,38]:rule(c,17,y,94,BLUSH)
text(c,'With love, Giftoori',55.5,27,12,'GSerif',WINE)
text(c,STORE,55.5,14,8);c.showPage();c.save()
# Gift tag: 50 x 80 + bleed. Hole centered 6 mm below trim top.
c=press('gift-tag-print.pdf',50,80)
box(c,0,0,56,86,IVORY);frame(c,6,6,44,74)
c.setStrokeColor(GOLD);c.circle(28*mm,77*mm,1.65*mm,fill=0,stroke=1)
logo(c,28,44,28);word(c,28,38,14)
text(c,'TO',11,28,7,'GSansBold',WINE,False);rule(c,19,27,44)
text(c,'FROM',11,17,7,'GSansBold',WINE,False);rule(c,22,16,44)
c.showPage();c.save()
# A4 cut-out sticker sheet, 16 square stickers (45 x 45 mm).
c=canvas.Canvas(str(BRAND/'packing-sticker-sheet.pdf'),pagesize=A4,pageCompression=1);c.setTitle('Giftoori - Packing sticker sheet')
text(c,'GIFTOORI  /  16 packing stickers',105,278,16,'GSerif',WINE)
text(c,'45 x 45 mm  |  A4  |  Print at actual size (100%)',105,269,9)
for r in range(4):
    for col in range(4):
        x=12+col*47;y=216-r*47
        box(c,x,y,45,45,IVORY);frame(c,x,y,45,45,GOLD)
        logo(c,x+22.5,y+16,25);word(c,x+22.5,y+10,11)
        text(c,'BEAUTIFULLY GIFTED',x+22.5,y+5,6,'GSansBold',WINE)
text(c,'Cut along gold borders. Test your printer scaling before production.',105,48,8)
c.showPage();c.save()
# Brand letterhead: A4, unobstructed body for correspondence.
c=canvas.Canvas(str(BRAND/'letterhead-print.pdf'),pagesize=A4,pageCompression=1);c.setTitle('Giftoori - Business letterhead')
logo(c,29,247,27);text(c,'GIFTOORI',49,263,24,'GSerif',WINE,False)
text(c,'Make every gift a little more you.',49,254,10,'GSans',BLACK,False)
rule(c,16,241,194);rule(c,16,27,194)
text(c,'Thoughtfully made. Beautifully gifted.',16,18,9,'GSans',WINE,False)
text(c,STORE,16,12,8,'GSans',BLACK,False);c.showPage();c.save()
# Brand guide / reference sheet.
c=canvas.Canvas(str(BRAND/'brand-guide.pdf'),pagesize=A4,pageCompression=1);c.setTitle('Giftoori - Brand guide')
box(c,0,0,210,297,IVORY)
logo(c,105,218,48);word(c,105,208,33)
text(c,'Make every gift a little more you.',105,197,13,'GSans',WINE)
rule(c,20,187,190)
text(c,'Identity palette',20,175,21,'GSerif',WINE,False)
colors=[(WINE,'Burgundy','#782E42'),(IVORY,'Ivory','#FAF5EB'),(GOLD,'Champagne','#C5A46D'),(BLUSH,'Blush','#E7C2C6'),(BLACK,'Espresso','#292321')]
for i,(color,name,value) in enumerate(colors):
    x=20+i*35;box(c,x,136,30,29,color);frame(c,x,136,30,29)
    text(c,name,x+15,128,8,'GSansBold',BLACK);text(c,value,x+15,122,8)
text(c,'Approved marks',20,108,21,'GSerif',WINE,False)
box(c,20,49,50,48,IVORY);frame(c,20,49,50,48);logo(c,45,55,36,mark)
box(c,80,49,50,48,WINE);logo(c,105,55,36,gold_mark)
box(c,140,49,50,48,IVORY);frame(c,140,49,50,48);logo(c,165,55,36,burgundy_mark)
text(c,'Full colour',45,43,8);text(c,'Gold mono',105,43,8);text(c,'Burgundy mono',165,43,8)
text(c,'Use generous clear space. Keep the G open; never stretch, redraw or add a bridge.',105,28,9)
text(c,'Bodoni Moda for headlines / DM Sans for body copy',105,18,9,'GSans',WINE)
c.showPage();c.save()
