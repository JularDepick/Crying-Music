"use client";

import { useApp } from "../useApp";
import { Icon } from "../Icon";
import { PillButton, ConfirmButton } from "../ui";
import SongList, { SortHeader } from "../SongList";
import styles from "../list.module.css";

/* 我的喜欢与最近播放: 数据源与批量动作不同, 其余结构一致, 合并为一份实现 */
export default function ListPage({ kind }: { kind: "liked" | "recent" }) {
  const { store } = useApp();
  const listId = kind === "liked" ? "likedlist" : "recentlist";
  const page = kind === "liked" ? "likedlist" : "recentlist";
  const entries = store.entriesFor(page);
  const batch = store.batchOf(listId);
  const allChecked = store.isAllChecked(entries);
  const checked = store.checkedEntries(entries);

  const playAll = () => {
    if (entries.length === 0) {
      return;
    }
    const start = store.selectionOf(listId) || entries[0].key;
    void store.playAll(entries, start);
  };

  const removeChecked = () => {
    if (checked.length === 0) {
      store.showToast("未勾选任何歌曲");
      return;
    }
    const keys = checked.map((one) => one.key);
    if (kind === "liked") {
      store.removeLiked(keys);
    } else {
      store.removeRecent(keys);
    }
    store.setBatch(listId, false);
  };

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 className={styles.title}>{kind === "liked" ? "我的喜欢" : "最近播放"}</h1>
        <div className={styles.functionRow}>
          <PillButton width={80} onClick={playAll}>
            <Icon name="playerbar/play" size={15} />
            播放
          </PillButton>
          <PillButton width={80} active={batch} onClick={() => store.setBatch(listId, !batch)}>
            <Icon name="function/batch" size={15} />
            {batch ? "取消" : "批量"}
          </PillButton>
          {batch ? (
            <>
              <PillButton width={80} onClick={() => store.setAllChecked(entries, !allChecked)}>
                <Icon name="function/check_mark" size={15} />
                {allChecked ? "取消全选" : "全选"}
              </PillButton>
              <ConfirmButton
                width={100}
                label={kind === "liked" ? "取消喜欢" : "移除记录"}
                confirmLabel={kind === "liked" ? "确认取消" : "确认移除"}
                iconName="function/delete"
                onConfirm={removeChecked}
              />
            </>
          ) : null}
        </div>
      </div>
      <SortHeader listId={listId} />
      <SongList listId={listId} entries={entries} />
    </div>
  );
}