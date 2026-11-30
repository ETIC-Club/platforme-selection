import type { CSSProperties, ReactNode } from "react";
import layout from "./dashboard.module.css";
import styles from "./Skeleton.module.css";

/** One shimmering placeholder block. Decorative: the label lives on the region. */
export function Skeleton({ width = "100%", height = 14, radius = 8, style }: { width?: number | string; height?: number | string; radius?: number | string; style?: CSSProperties }) {
  return <span aria-hidden="true" className={styles.block} style={{ width, height, borderRadius: radius, ...style }} />;
}

/** Announces loading once to screen readers, whatever the shapes inside. */
function Region({ label, children, className = styles.stack }: { label: string; children: ReactNode; className?: string }) {
  return <div role="status" aria-busy="true" className={className}><span className={styles.srOnly}>{label}</span>{children}</div>;
}

const range = (count: number) => Array.from({ length: count }, (_, i) => i);
// Varied but deterministic widths look like text without causing hydration differences.
const widthAt = (i: number) => `${[72, 54, 86, 63, 78, 48][i % 6]}%`;

function Stats({ count }: { count: number }) {
  return <div className={styles.stats}>{range(count).map((i) => <div className={styles.card} key={i}><Skeleton width={widthAt(i)} height={11} /><Skeleton width={56} height={26} /></div>)}</div>;
}
function Panel({ lines }: { lines: number }) {
  return <div className={styles.card}><Skeleton width={180} height={18} />{range(lines).map((i) => <Skeleton key={i} width={widthAt(i)} />)}</div>;
}
function Rows({ rows }: { rows: number }) {
  return <>{range(rows).map((i) => <div className={styles.row} key={i}>
    <Skeleton width={40} height={40} radius="50%" style={{ flex: "none" }} />
    <div className={styles.lines}><Skeleton width={widthAt(i)} /><Skeleton width={widthAt(i + 3)} height={10} /></div>
    <Skeleton width={84} height={28} radius={999} style={{ flex: "none" }} />
  </div>)}</>;
}
function Table({ rows, columns }: { rows: number; columns: number }) {
  const grid = { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` };
  return <div className={styles.table}>
    <div className={`${styles.tableRow} ${styles.tableHead}`} style={grid}>{range(columns).map((c) => <Skeleton key={c} width="50%" height={11} />)}</div>
    {range(rows).map((r) => <div className={styles.tableRow} style={grid} key={r}>{range(columns).map((c) => <Skeleton key={c} width={widthAt(r + c)} />)}</div>)}
  </div>;
}

export const ListSkeleton = ({ rows = 5, label = "Chargement…" }: { rows?: number; label?: string }) =>
  <Region label={label}><Rows rows={rows} /></Region>;

export const TableSkeleton = ({ rows = 6, columns = 5, label = "Chargement…" }: { rows?: number; columns?: number; label?: string }) =>
  <Region label={label}><Table rows={rows} columns={columns} /></Region>;

/** Placeholder rows for an existing <tbody>. */
export function TableRowsSkeleton({ rows = 6, columns, label = "Chargement…" }: { rows?: number; columns: number; label?: string }) {
  return <>{range(rows).map((r) => <tr key={r} aria-busy="true">{range(columns).map((c) => <td key={c}>
    {r === 0 && c === 0 && <span role="status" className={styles.srOnly}>{label}</span>}
    <Skeleton width={widthAt(r + c)} />
  </td>)}</tr>)}</>;
}

export const CardsSkeleton = ({ count = 3, label = "Chargement…" }: { count?: number; label?: string }) =>
  <Region label={label}>{range(count).map((i) => <div className={styles.eventCard} key={i}>
    <Skeleton width={64} height={64} radius={14} style={{ flex: "none" }} />
    <div className={styles.lines}><Skeleton width={widthAt(i)} height={18} /><Skeleton width="35%" height={11} /><Skeleton width="55%" height={8} /></div>
    <Skeleton width={40} height={40} radius="50%" style={{ flex: "none" }} />
  </div>)}</Region>;

/** Title, metric tiles and panels: both event dashboards share this silhouette. */
export const DashboardSkeleton = ({ tiles = 8, label = "Chargement du tableau de bord…" }: { tiles?: number; label?: string }) =>
  <Region label={label}><Skeleton width={220} height={28} /><Stats count={tiles} /><Panel lines={3} /><Table rows={4} columns={4} /></Region>;

export const ProfileSkeleton = ({ label = "Chargement de la candidature…" }: { label?: string }) =>
  <Region label={label}>
    <Skeleton width={160} height={12} />
    <div className={styles.row}><Skeleton width={64} height={64} radius="50%" style={{ flex: "none" }} /><div className={styles.lines}><Skeleton width="40%" height={22} /><Skeleton width="60%" /></div></div>
    <div className={styles.tabs}>{range(5).map((i) => <Skeleton key={i} width={96} height={30} radius={999} />)}</div>
    <Panel lines={6} />
  </Region>;

/** The whole application frame, shown while the session or a route is loading. */
export function AppShellSkeleton({ label = "Chargement de la session…" }: { label?: string }) {
  return <div className={layout.dashboardWrapper}>
    <div className={layout.appChrome}><aside className={layout.sidebar}><div className={styles.stack}>
      <Skeleton width="70%" height={36} />{range(5).map((i) => <Skeleton key={i} width={widthAt(i)} height={22} />)}
    </div></aside></div>
    <div className={layout.contentWrapper}>
      <div className={layout.appChrome}><div className={styles.topbar}><Skeleton width="34%" height={38} /><Skeleton width={190} height={42} /></div></div>
      <main className={layout.mainContainer}><Region label={label}><Skeleton width={220} height={28} /><Rows rows={5} /></Region></main>
    </div>
  </div>;
}
