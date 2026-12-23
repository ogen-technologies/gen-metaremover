"""Crée des fichiers temporaires et compare leur décodage avec PIL et FFmpeg."""
import json
import struct
import subprocess
import zipfile
from pathlib import Path
from tempfile import TemporaryDirectory
from PIL import Image, ImageSequence, PngImagePlugin, TiffImagePlugin

ROOT = Path(__file__).resolve().parent.parent


def run(*args):
    return subprocess.check_output(args, cwd=folder)


def ffmpeg(*args):
    return run('ffmpeg', '-v', 'error', '-nostdin', '-y', *args)


def create_images():
    im = Image.effect_noise((320, 176), 20).convert('RGB')
    exif = Image.Exif()
    F = TiffImagePlugin.IFDRational
    exif[0x010f] = 'Optique'
    exif[0x0112] = 6
    exif[0x013b] = 'NomPrive'
    exif[0x8769] = {36867: '2025:10:01 11:10:09', 0xA431: 'AH12', 0x9286: b'ASCII\0\0\0Carnet'}
    exif[0x8825] = {1: 'N', 2: (F(48), F(2), F(32,10)), 3: 'E', 4: (F(3), F(26), F(0))}
    xmp = (b'<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">'
           b'<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" dc:description="Pic">'
           b'<dc:creator><rdf:Seq><rdf:li>Maia</rdf:li><rdf:li>Leo</rdf:li></rdf:Seq></dc:creator>'
           b'</rdf:Description></rdf:RDF></x:xmpmeta>')
    im.save(folder/'a.jpeg', quality=94, exif=exif, progressive=True, dpi=(300,300))
    def segment(code, data):
        return bytes([255,code]) + struct.pack('>H', len(data)+2) + data
    iptc = b'\x1c\x02\x50\0\x05Louis\x1c\x02\x5a\0\x05Paris'
    ps = b'Photoshop 3.0\0' + b'8BIM\x04\x04\0\0' + struct.pack('>I',len(iptc)) + iptc
    jpeg = (folder/'a.jpeg').read_bytes()
    jpeg = jpeg[:2] + segment(0xe1, b'http://ns.adobe.com/xap/1.0/\0'+xmp) + segment(0xed,ps) + jpeg[2:]
    (folder/'a.jpeg').write_bytes(jpeg[:-2]+segment(0xfe,b'ApresScan')+jpeg[-2:]+b'FinPrivee')
    png = PngImagePlugin.PngInfo()
    png.add_text('Author','René')
    png.add_text('Keywords','Voyage et cuisine',zip=True)
    png.add_itxt('Title','Printemps à Paris',zip=True)
    png.add_itxt('XML:com.adobe.xmp',xmp.decode(),zip=True)
    im.putalpha(123)
    im.save(folder/'a.png',exif=exif,pnginfo=png)
    im.save(folder/'mouvement.png', save_all=True, duration=[120,210], loop=2,
            append_images=[im.transpose(Image.Transpose.FLIP_LEFT_RIGHT)], exif=exif, pnginfo=png)
    palette = im.convert('P', palette=Image.Palette.ADAPTIVE, colors=16)
    palette.save(folder/'palette.png',transparency=5,exif=exif,pnginfo=png)


def create_audio():
    ffmpeg('-f','lavfi','-i','sine=frequency=425:duration=1.63','-metadata','title=Balade',
           '-metadata','artist=Cécile','-metadata','album=Promenade','-metadata','comment=MessagePrive',
           '-write_bext','1','-metadata','description=Enregistrement','-metadata','originator=Studio','a.wav')
    for version in [3,4]:
        ffmpeg('-i','a.wav','-map_metadata','-1','-metadata','artist=Cécile','-metadata','title=Balade',
               '-metadata','copyright=IdentifiantPrive','-metadata','comment=Chanson',
               '-write_id3v1','1','-id3v2_version',str(version),f'id3v2{version}.mp3')
    ffmpeg('-i','id3v23.mp3','-i','a.jpeg','-map','0:a','-map','1:v','-c','copy',
           '-metadata:s:v:0','comment=Cover (front)','pochette.mp3')
    # Vérifier les balises APE avant le pied ID3v1.
    mp3 = folder/'id3v24.mp3'
    source = mp3.read_bytes()
    assert source[-128:-125] == b'TAG'
    text = b'Original'
    item = struct.pack('<II',len(text),0)+b'Artist\0'+text
    header = b'APETAGEX'+struct.pack('<IIII',2000,len(item)+32,1,0xa0000000)+bytes(8)
    footer = b'APETAGEX'+struct.pack('<IIII',2000,len(item)+32,1,0x80000000)+bytes(8)
    mp3.write_bytes(source[:-128]+header+item+footer+source[-128:])
    # Vérifier le padding sur un bloc XML de longueur impaire.
    wav = folder/'a.wav'
    source = wav.read_bytes()
    xml = b'<BWFXML><SCENE>Interieur</SCENE><TAKE>07</TAKE></BWFXML>'
    block = b'iXML'+struct.pack('<I',len(xml))+xml+bytes(len(xml)%2)
    wav.write_bytes(b'RIFF'+struct.pack('<I',len(source)+len(block)-8)+source[8:]+block)


def create_webm():
    options = ['-metadata','title=Balade','-metadata','artist=NomWebPrive','-metadata',
               'location=Lyon','-metadata','creation_time=2025-01-03T08:18:12Z']
    ffmpeg('-f','lavfi','-i','testsrc2=s=240x120:r=15:duration=1.2','-f','lavfi',
           '-i','sine=frequency=440:duration=1.2', *options,'-metadata:s:v:0','title=Film',
           '-metadata:s:a:0','language=fra','-c:v','libvpx-vp9','-threads','2','-speed','5',
           '-c:a','libopus','v.webm')
    ffmpeg('-f','lavfi','-i','sine=frequency=440:duration=1', *options,'-c:a','libopus','a.webm')


def validate(file,kind):
    original = folder/file
    for name in ['clean-'+file,'one-'+file]:
        changed = folder/name
        if kind == 'image':
            with Image.open(original) as a, Image.open(changed) as b:
                assert a.size == b.size and a.mode == b.mode
                def frames(image):
                    return [(frame.convert('RGBA').tobytes(),frame.info.get('duration'))
                            for frame in ImageSequence.Iterator(image)]
                assert frames(a) == frames(b) and a.info.get('loop') == b.info.get('loop')
                if name.startswith('clean'):
                    assert not b.getexif() and 'xmp' not in b.info and 'comment' not in b.info
                else:
                    assert 0x013b not in b.getexif() and b.getexif().get_ifd(0x8825)[1]=='N'
        else:
            def decode(path):
                # Les paquets Opus de WebM sont déjà délimités par le conteneur.
                options = ['-fflags', '+noparse+nofillin'] if path.suffix=='.webm' else []
                streams = '0:a' if path.suffix=='.mp3' else '0'
                return ffmpeg('-xerror',*options,'-i',path,'-map',streams,'-f','streamhash','-hash','sha256','-')
            assert decode(original) == decode(changed), name
            if file == 'pochette.mp3':
                assert ((folder/'a.jpeg').read_bytes() in changed.read_bytes()) == name.startswith('one-')
            if name.startswith('clean'):
                attrs = json.loads(run('ffprobe','-v','error','-of','json','-show_entries','format_tags:stream_tags',changed))
                for record in [attrs['format'],*attrs['streams']]:
                    assert not any(record.get('tags',{}).values()), attrs
    print(file, '— contenu décodé identique et balises contrôlées')


if __name__ == '__main__':
    with TemporaryDirectory(prefix='gen-metaclean-') as tmp:
        folder = Path(tmp)
        create_images()
        create_audio()
        create_webm()
        cases = [
            ('a.jpeg',['NomPrive','48°','Maia','Leo','Paris','Louis','ApresScan','Carnet']),
            ('a.png',['NomPrive','48°','Maia','Leo','Printemps à Paris','Voyage et cuisine','René']),
            ('mouvement.png',['NomPrive','Maia','Printemps à Paris']),
            ('palette.png',['NomPrive','Maia','Printemps à Paris']),
            ('a.wav',['MessagePrive','Cécile','Balade','Studio','Enregistrement','Interieur']),
            ('id3v23.mp3',['IdentifiantPrive','Cécile','Balade']),
            ('id3v24.mp3',['IdentifiantPrive','Cécile','Balade','Original']),
            ('pochette.mp3',['IdentifiantPrive','Cécile','image/jpeg']),
            ('a.webm',['NomWebPrive','Balade','Lyon','2025-01-03']),
            ('v.webm',['NomWebPrive','Film','Lyon','fra'])
        ]
        data = [dict(file=f,values=v,secret=v[0]) for f,v in cases]
        (folder/'cases.json').write_text(json.dumps(data))
        run_results = run('node',ROOT/'tests/roundtrip.cjs',folder)
        print(run_results.decode(),end='')
        with zipfile.ZipFile(folder/'gen-metaclean.zip') as archive:
            assert archive.namelist() == [file for file,_ in cases]
            for file,_ in cases:
                assert archive.read(file) == (folder/('clean-'+file)).read_bytes(), file
            print('ZIP vérifié —', len(cases), 'noms et contenus identiques aux copies nettoyées.')
        for file,_ in cases:
            validate(file, 'image' if file.endswith(('.jpeg','.png')) else 'audio')
