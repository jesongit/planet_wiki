"""Join explicitly referenced videos to exported frame paths."""
from pathlib import Path
import csv

MEDIA=Path(__file__).resolve().parents[1]/'media'


def read(name):
    with (MEDIA/name).open(encoding='utf-8-sig',newline='') as h:
        return list(csv.DictReader(h))


def main():
    clips={r['source']:r for r in read('video/coverage.csv')}
    refs=read('视频配置引用.csv')
    with (MEDIA/'条目与展示图片.csv').open('w',encoding='utf-8-sig',newline='') as f:
        w=csv.writer(f);w.writerow(['编号空间','条目ID','条目名','页序','图片文件','帧号','视频源路径','配置行偏移'])
        for r in refs:
            clip=clips[r['实际视频路径'].split('VideoAssets/')[1]]
            if not clip['frames']:continue
            for frame,index in zip(clip['frames'].split('|'),clip['presentation_frame_indices'].split('|'),strict=True):
                output='video/'+frame
                assert (MEDIA/output).is_file(),output
                w.writerow([r['编号空间'],r['条目编号'],r['条目名'],r['页序'],output,index,r['实际视频路径'],r['行偏移']])

if __name__=='__main__':main()
