using System;
using System.IO;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
class IconBuilder {
 static byte[] Draw(int size){
  int scale=8;
  using(var hi=new Bitmap(size*scale,size*scale))
  using(var g=Graphics.FromImage(hi))
  using(var path=new GraphicsPath()){
   g.SmoothingMode=SmoothingMode.AntiAlias;
   g.ScaleTransform(size*scale/256f,size*scale/256f);
   path.AddArc(6,6,112,112,180,90);path.AddArc(138,6,112,112,270,90);
   path.AddArc(138,138,112,112,0,90);path.AddArc(6,138,112,112,90,90);path.CloseFigure();
   using(var fill=new LinearGradientBrush(new Point(128,0),new Point(128,256),Color.FromArgb(42,43,46),Color.FromArgb(2,2,3)))
    g.FillPath(fill,path);
   using(var rim=new LinearGradientBrush(new Point(128,0),new Point(128,256),Color.FromArgb(191,192,195),Color.FromArgb(79,80,83)))
   using(var pen=new Pen(rim,Math.Max(3f,216f/size)))g.DrawPath(pen,path);
   int gap=size<=24?15:11;
   g.FillPolygon(Brushes.White,new Point[]{new Point(38,196),new Point(101,58),new Point(140,58),new Point(77,196)});
   path.Reset();path.AddLine(77+gap,196,140+gap,58);path.AddLine(140+gap,58,186,58);
   path.AddBezier(186,58,220,58,229,83,215,114);
   path.AddLine(215,114,201,142);path.AddLine(201,142,146,142);
   path.AddLine(146,142,121,196);path.CloseFigure();g.FillPath(Brushes.White,path);
   using(var img=new Bitmap(size,size))
   using(var down=Graphics.FromImage(img))
   using(var data=new MemoryStream()){
    down.InterpolationMode=InterpolationMode.HighQualityBicubic;down.PixelOffsetMode=PixelOffsetMode.Half;
    down.DrawImage(hi,0,0,size,size);img.Save(data,ImageFormat.Png);
    return data.ToArray();
   }
  }
 }
 static void Main(){
  var sizes=new[]{16,20,24,32,40,48,64,80,96,128,256};
  var layers=Array.ConvertAll(sizes,Draw);
  using(var w=new BinaryWriter(File.Create("app/logo.ico"))){
   w.Write((short)0);w.Write((short)1);w.Write((short)sizes.Length);
   int offset=6+16*sizes.Length;
   for(int i=0;i<sizes.Length;i++){
    w.Write((byte)sizes[i]);w.Write((byte)sizes[i]);w.Write((short)0);w.Write((short)1);w.Write((short)32);
    w.Write(layers[i].Length);w.Write(offset);offset+=layers[i].Length;
   }
   foreach(var layer in layers)w.Write(layer);
   File.WriteAllBytes("app/logo.png",layers[layers.Length-1]);
   File.WriteAllBytes("build/icon40.png",layers[4]);
  }
 }
}
