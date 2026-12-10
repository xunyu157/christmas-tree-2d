import { useState, type ReactNode } from 'react';
import { FONTS, GREETING_MAX, NAME_MAX, DEFAULT_GREETING, type FontId, type Own, type SceneChoice, type TreeLook } from './choices';

/** Ready-made colourings for a tree painted on a dark sheet: sheet, tree, star, lights. */
const SCHEMES: readonly { name: string; paper: string | null; leaf: string | null; star: string | null; lights: string | null }[] = [
  { name: '原样', paper: null, leaf: null, star: null, lights: null },
  { name: '冰蓝', paper: '#0f1826', leaf: '#b4d2f0', star: '#eaf4ff', lights: '#dff0ff' },
  { name: '暖金', paper: '#1c1510', leaf: '#eed9ae', star: '#ffe9a8', lights: '#fff0c8' },
  { name: '松绿', paper: '#0e1a17', leaf: '#9fd2b4', star: '#f5dfae', lights: '#fff4dc' },
  { name: '玫红', paper: '#1f1119', leaf: '#f2b0cc', star: '#ffe1ea', lights: '#fff0f5' },
];

/** Skies for a look that is dark to begin with. */
const SKIES: readonly { name: string; paper: string }[] = [
  { name: '午夜蓝', paper: '#131a3a' },
  { name: '暮紫', paper: '#2e2140' },
  { name: '墨绿', paper: '#0f2420' },
  { name: '雪夜灰', paper: '#2c3442' },
];

/** The parts of the panel. On a small screen one is shown at a time, picked from a row of tabs. */
const TABS = [
  ['tree', '树'],
  ['scene', '背景'],
  ['greet', '祝福语'],
  ['cover', '封面'],
  ['style', '画风'],
] as const;
type Tab = (typeof TABS)[number][0];

const INKS = ['#fbf7ff', '#f5dfae', '#ffc9dd', '#bfe0ff', '#2a2826'];

interface Props {
  scene: SceneChoice;
  look: TreeLook;
  own: Own;
  onScene: (next: SceneChoice) => void;
  onLook: (next: TreeLook) => void;
  /** Put the panel away (shown as a button where the panel covers the tray, on a phone). */
  onClose: () => void;
  /** Things the toolbar has no room for on a phone; shown at the head of the panel there. */
  children?: ReactNode;
}

function Slider(props: { label: string; value: number; max: number; min?: number; step?: number; onChange: (v: number) => void }) {
  return (
    <label className="row">
      <span>{props.label}</span>
      <input
        type="range"
        min={props.min ?? 0}
        max={props.max}
        step={props.step ?? 1}
        value={props.value}
        onChange={(e) => props.onChange(Number(e.target.value))}
      />
      <output>{props.step && props.step < 1 ? props.value.toFixed(1) : props.value}</output>
    </label>
  );
}

function Colour(props: { label: string; value: string | null; fallback: string; onChange: (v: string | null) => void }) {
  return (
    <label className="row">
      <span>{props.label}</span>
      <input type="color" value={props.value ?? props.fallback} onChange={(e) => props.onChange(e.target.value)} />
      <button type="button" className="link" disabled={props.value === null} onClick={() => props.onChange(null)}>
        还原
      </button>
    </label>
  );
}

/** The maker's panel: everything about the tree, the scene and the greeting that can be chosen. */
export function Customize({ scene, look, own, onScene, onLook, onClose, children }: Props) {
  const greet = scene.greet;
  const setGreet = (patch: Partial<SceneChoice['greet']>): void => onScene({ ...scene, greet: { ...greet, ...patch } });
  const untouched =
    look.leaf === null && look.star === null && look.lights === null && scene.paper === null;
  const [tab, setTab] = useState<Tab>('tree');
  /** Marks the part in view; only a small screen hides the others. */
  const part = (name: Tab, extra = ''): string => `${extra}${tab === name ? ' shown' : ''}`.trim();

  return (
    <aside className="panel" aria-label="调整">
      <div className="panel-head">
        <div className="tabs" role="tablist" aria-label="调整哪一部分">
          {TABS.filter(([name]) => name !== 'style' || children).map(([name, label]) => (
            <button
              key={name}
              type="button"
              role="tab"
              aria-selected={tab === name}
              className={tab === name ? 'tab active' : 'tab'}
              onClick={() => setTab(name)}
            >
              {label}
            </button>
          ))}
        </div>
        <button type="button" className="chip panel-close" onClick={onClose}>
          调好了
        </button>
      </div>
      {children && <section className={part('style', 'phone')}>{children}</section>}
      <section className={part('tree')}>
        <h2>树</h2>
        {own.dark && (
          <div className="swatches" role="group" aria-label="配色方案">
            {SCHEMES.map((s) => {
              const active = scene.paper === s.paper && look.leaf === s.leaf && look.star === s.star && look.lights === s.lights;
              return (
                <button
                  key={s.name}
                  type="button"
                  className={active ? 'scheme active' : 'scheme'}
                  aria-pressed={active}
                  onClick={() => {
                    onScene({ ...scene, paper: s.paper });
                    onLook({ ...look, leaf: s.leaf, star: s.star, lights: s.lights });
                  }}
                >
                  <i style={{ background: s.paper ?? own.paper }}>
                    <b style={{ background: s.leaf ?? own.leaf }} />
                  </i>
                  {s.name}
                </button>
              );
            })}
          </div>
        )}
        <Colour label="树的颜色" value={look.leaf} fallback={own.leaf} onChange={(leaf) => onLook({ ...look, leaf })} />
        <Colour label="树顶星星" value={look.star} fallback={own.star} onChange={(star) => onLook({ ...look, star })} />
        <Colour label="灯的颜色" value={look.lights} fallback={own.lights} onChange={(lights) => onLook({ ...look, lights })} />
        {own.ornaments !== null && (
          <Slider
            label="灯的数量"
            max={own.ornamentsMax}
            value={look.ornaments ?? own.ornaments}
            onChange={(ornaments) => onLook({ ...look, ornaments })}
          />
        )}
        {own.garlands !== null && (
          <Slider
            label="绕树的线"
            max={own.garlandsMax}
            value={look.garlands ?? own.garlands}
            onChange={(garlands) => onLook({ ...look, garlands })}
          />
        )}
        <button
          type="button"
          className="chip"
          disabled={untouched}
          onClick={() => {
            onScene({ ...scene, paper: null });
            onLook({ ...look, leaf: null, star: null, lights: null });
          }}
        >
          颜色全部还原
        </button>
      </section>

      <section className={part('scene')}>
        <h2>背景</h2>
        <Colour label="背景颜色" value={scene.paper} fallback={own.paper} onChange={(paper) => onScene({ ...scene, paper })} />
        {own.dark && (
          <div className="swatches" role="group" aria-label="夜空">
            {SKIES.map((sky) => (
              <button
                key={sky.paper}
                type="button"
                className={scene.paper === sky.paper ? 'dot active' : 'dot'}
                title={sky.name}
                aria-label={`夜空 ${sky.name}`}
                aria-pressed={scene.paper === sky.paper}
                style={{ background: sky.paper }}
                onClick={() => onScene({ ...scene, paper: sky.paper })}
              />
            ))}
          </div>
        )}
        <Slider label="飘雪" max={300} value={scene.snow ?? own.snow} onChange={(snow) => onScene({ ...scene, snow })} />
        <Slider label="光斑" max={60} value={scene.bokeh ?? own.bokeh} onChange={(bokeh) => onScene({ ...scene, bokeh })} />
        <Slider label="星星" max={300} step={10} value={scene.stars} onChange={(stars) => onScene({ ...scene, stars })} />
        <Slider label="远处小树" max={14} value={scene.farTrees} onChange={(farTrees) => onScene({ ...scene, farTrees })} />
        <label className="row check">
          <input type="checkbox" checked={scene.moon} onChange={(e) => onScene({ ...scene, moon: e.target.checked })} />
          月亮
        </label>
        {(
          [
            ['snowman', '雪人'],
            ['lamp', '路灯'],
            ['deer', '小鹿'],
            ['cabin', '小木屋'],
            ['aurora', '极光'],
          ] as const
        ).map(([key, name]) => (
          <label className="row check" key={key}>
            <input type="checkbox" checked={scene[key]} onChange={(e) => onScene({ ...scene, [key]: e.target.checked })} />
            {name}
          </label>
        ))}
        <label className="row check">
          <input
            type="checkbox"
            checked={scene.ground ?? own.ground}
            onChange={(e) => onScene({ ...scene, ground: e.target.checked })}
          />
          雪地
        </label>
      </section>

      <section className={part('greet')}>
        <h2>祝福语</h2>
        <label className="row check">
          <input type="checkbox" checked={greet.on} onChange={(e) => setGreet({ on: e.target.checked })} />
          写在画上
        </label>
        <input
          className="field"
          type="text"
          aria-label="祝福语"
          placeholder={DEFAULT_GREETING}
          maxLength={GREETING_MAX}
          disabled={!greet.on}
          value={greet.text}
          onChange={(e) => setGreet({ text: e.target.value })}
        />
        <div className="swatches" role="group" aria-label="字体">
          {(Object.keys(FONTS) as FontId[]).map((id) => (
            <button
              key={id}
              type="button"
              className={greet.font === id ? 'chip small active' : 'chip small'}
              aria-pressed={greet.font === id}
              disabled={!greet.on}
              style={{ fontFamily: FONTS[id].family }}
              onClick={() => setGreet({ font: id })}
            >
              {FONTS[id].name}
            </button>
          ))}
        </div>
        <Slider label="大小" min={0.4} max={2.5} step={0.1} value={greet.size} onChange={(size) => setGreet({ size })} />
        <div className="swatches" role="group" aria-label="文字颜色">
          <button
            type="button"
            className={greet.color === null ? 'chip small active' : 'chip small'}
            aria-pressed={greet.color === null}
            onClick={() => setGreet({ color: null })}
          >
            自动
          </button>
          {INKS.map((ink) => (
            <button
              key={ink}
              type="button"
              className={greet.color === ink ? 'dot active' : 'dot'}
              aria-label={`文字颜色 ${ink}`}
              aria-pressed={greet.color === ink}
              style={{ background: ink }}
              onClick={() => setGreet({ color: ink })}
            />
          ))}
          <input
            type="color"
            aria-label="自选文字颜色"
            value={greet.color ?? (own.dark ? '#fbf7ff' : '#2a2826')}
            onChange={(e) => setGreet({ color: e.target.value })}
          />
        </div>
        <p className="tip">在画面上直接拖动祝福语可以换位置。</p>
      </section>

      <section className={part('cover')}>
        <h2>卡片封面</h2>
        <label className="row">
          <span>送给谁</span>
          <input
            className="field"
            type="text"
            placeholder="对方的名字，可不填"
            maxLength={NAME_MAX}
            value={greet.to}
            onChange={(e) => setGreet({ to: e.target.value })}
          />
        </label>
        <label className="row">
          <span>署名</span>
          <input
            className="field"
            type="text"
            placeholder="你的名字，可不填"
            maxLength={NAME_MAX}
            value={greet.from}
            onChange={(e) => setGreet({ from: e.target.value })}
          />
        </label>
        <p className="tip">对方打开链接先看到封面，点一下拆开，树才开始画。点"预览"可以先看看。</p>
      </section>
    </aside>
  );
}
