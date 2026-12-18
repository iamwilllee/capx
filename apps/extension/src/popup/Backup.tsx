import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import {
  backup,
  config,
  configKey,
  decode,
  localData,
  request,
  restore,
  summary,
  type Config,
  type Version,
} from '../lib/backup';

export function Backup() {
  const [saved, setSaved] = useState<Config>();
  const [repo, setRepo] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [history, setHistory] = useState<Version[]>([]);
  const [preview, setPreview] = useState<{
    before: Record<string, unknown>;
    after: ReturnType<typeof decode>;
    version: Version;
  }>();
  useEffect(() => {
    const update = () => void config().then(setSaved);
    update();
    const change = (changes: Record<string, unknown>, area: string) => {
      if (area === 'local' && changes[configKey]) update();
    };
    chrome.storage.onChanged.addListener(change);
    return () => chrome.storage.onChanged.removeListener(change);
  }, []);
  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setNotice('');
    try {
      await fn();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : '操作失败，请重试');
    } finally {
      setBusy(false);
    }
  }
  function connect() {
    void run(async () => {
      const target = repo
        .trim()
        .replace(/^https:\/\/github\.com\//i, '')
        .replace(/\/$/, '');
      if (!(await chrome.permissions.request({ permissions: ['nativeMessaging'] })))
        throw Error('需要本机通信权限');
      const result = await request(target, 'check');
      await chrome.storage.local.set({ [configKey]: { repo: result.repo, auto: false } });
      setNotice('已验证私有仓库，尚未上传数据');
    });
  }
  return (
    <details className="backup">
      <summary>备份与恢复</summary>
      <div className="backup-body">
        {!saved ? (
          <>
            <small>
              通过本机 GitHub CLI 连接已有的私有仓库。请先安装 Capx 本机服务并运行 gh auth login。
            </small>
            <Input
              size="sm"
              aria-label="GitHub 私有仓库"
              placeholder="用户名/仓库名"
              value={repo}
              onChange={(e) => setRepo(e.target.value)}
            />
            <Button size="sm" disabled={busy || !repo.trim()} onClick={connect}>
              连接 GitHub
            </Button>
          </>
        ) : (
          <>
            <strong>{saved.repo}</strong>
            <small>
              配方、启用状态、站点设置、隐藏规则、名单和图片、灵感库（含喜欢、笔记和标签）及黑名单将写入 GitHub
              历史。仓库成员可读。请勿在链接或配方中保存密钥。不会备份 Agent 对话或浏览器凭证。
            </small>
            {saved.last && <small>上次备份 · {new Date(saved.last).toLocaleString()}</small>}
            {saved.error && <small role="alert">{saved.error}</small>}
            {!preview ? (
              <>
                <div className="backup-actions">
                  <Button
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                      run(async () => {
                        const result = await backup();
                        setHistory([]);
                        if (result) setNotice('备份完成 · ' + result);
                      })
                    }
                  >
                    立即备份
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      run(async () => {
                        const { items } = await request(saved.repo, 'history');
                        setHistory(items);
                        if (!items.length) setNotice('尚无 Capx 备份');
                      })
                    }
                  >
                    历史与恢复
                  </Button>
                </div>
                <Checkbox
                  label="变更后自动备份"
                  checked={saved.auto}
                  disabled={busy}
                  onCheckedChange={(auto) =>
                    run(async () => {
                      await chrome.storage.local.set({ [configKey]: { ...saved, auto } });
                      setNotice(auto ? '停止修改 2 分钟后备份，仅上传本机变更后的快照' : '自动备份已关闭');
                    })
                  }
                />
                {history.length > 0 && (
                  <div className="backup-body">
                    <small>最近 30 个版本 · 选择后预览</small>
                    {history.map((v) => (
                      <Button
                        key={v.sha}
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        onClick={() =>
                          run(async () => {
                            const after = decode((await request(saved.repo, 'read', v.sha)).text);
                            setPreview({ version: v, before: await localData(), after });
                          })
                        }
                      >
                        {new Date(v.at).toLocaleString()} · {v.sha.slice(0, 7)}
                      </Button>
                    ))}
                  </div>
                )}
                <Button size="sm" variant="secondary"
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      await chrome.storage.local.remove(configKey);
                      setHistory([]);
                      setRepo('');
                      setNotice('已断开，仓库中的备份会保留');
                    })
                  }
                >
                  断开仓库
                </Button>
              </>
            ) : (
              <>
                <strong>恢复到 {new Date(preview.version.at).toLocaleString()}</strong>
                <small>本机 · {summary(preview.before)}</small>
                <small>备份 · {summary(preview.after)}</small>
                <p>
                  将替换所有站点的配方、设置、名单和收藏，清除本机配方撤销历史。未备份的变更将丢失。网站授权需单独设置。
                </p>
                <div className="backup-actions">
                  <Button variant="outline" size="sm" disabled={busy} onClick={() => setPreview(undefined)}>
                    取消
                  </Button>
                  <Button
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                      run(async () => {
                        await restore(preview.after, preview.before);
                        setPreview(undefined);
                        setHistory([]);
                        setNotice('恢复完成，请刷新已打开的网站');
                      })
                    }
                  >
                    确认替换本机数据
                  </Button>
                </div>
              </>
            )}
          </>
        )}
        {(busy || notice) && <small role="status">{busy ? '处理中，请保持侧栏打开…' : notice}</small>}
      </div>
    </details>
  );
}
