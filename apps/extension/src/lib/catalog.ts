import reader from '../../../../skills/capx/assets/x-reader.capx.json';
import creator from '../../../../skills/capx/assets/x-creator.capx.json';
import github from '../../../../skills/capx/assets/github-focus.capx.json';
import youtube from '../../../../skills/capx/assets/youtube-focus.capx.json';
import reddit from '../../../../skills/capx/assets/reddit-focus.capx.json';
import library from '../../../../skills/capx/assets/x-library.capx.json';
import gallery from '../../../../skills/capx/assets/x-gallery.capx.json';
import free from '../../../../skills/capx/assets/x-free.capx.json';
import premium from '../../../../skills/capx/assets/x-premium.capx.json';
import { parsePreset } from './recipe';

function entry(raw: unknown, description: string, color: string) {
  const preset = parsePreset(raw);
  return { preset, description, color, host: preset.hosts[0] };
}
export const catalog = [
  entry(reader, '保留原版布局，隐藏会员、创作入口和订阅提示。', '#157764'),
  entry(creator, '保留创作工具，隐藏推广、趋势和推荐关注。', '#3656bd'),
  entry(github, '给长文档加上目录，放宽行距并调整代码块。', '#695394'),
  entry(youtube, '收起评论区和侧栏，专注观看视频。', '#ae4146'),
  entry(reddit, '隐藏侧栏，缩小帖子间距，快速浏览讨论。', '#ad5624'),
  entry(library, '把本地阅读清单和关注话题放到信息流两侧。', '#286695'),
  entry(gallery, '在两侧留白浏览博主画廊。图片会从外部 CDN 加载。', '#914c73'),
  entry(free, '深色宽屏阅读，配合常看博主、话题和快捷链接。', '#324f68'),
  entry(premium, '保留会员导航，加入常看博主、话题和快捷链接。', '#267379'),
];
export const pendingKey = (tabId: number) => 'capx:trial:' + tabId;
export function openHub(section: 'market' | 'guide', host?: string) {
  const url = new URL(chrome.runtime.getURL('hub.html'));
  if (host && catalog.some((item) => item.host === host)) url.searchParams.set('site', host);
  url.hash = section;
  void chrome.tabs.create({ url: url.href });
}
