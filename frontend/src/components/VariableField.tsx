import {
  CSSProperties,
  KeyboardEvent,
  MutableRefObject,
  ReactNode,
  RefObject,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';

export interface AutocompleteVariable {
  id: string;
  name: string;
  scope: 'internal' | 'input' | 'output';
  valueType: string;
  defaultValue: string;
  description?: string;
}

const VAR_TOKEN_REGEX = /(\{\{[^}]*\}\})/g;
const VAR_ROOT_NAME_REGEX = /^\{\{\s*([A-Za-z0-9_]+)/;
const OPEN_TRIGGER_REGEX = /\{\{([A-Za-z0-9_.\[\]]*)$/;

export function renderHighlightedVarText(
  value: string,
  variables: AutocompleteVariable[]
): ReactNode {
  if (!value) return null;

  const scopeByName = new Map<string, AutocompleteVariable['scope']>();
  for (const v of variables) {
    const clean = v.name.trim();
    if (clean) scopeByName.set(clean, v.scope);
  }

  const parts = value.split(VAR_TOKEN_REGEX);
  return parts.map((part, idx) => {
    if (part.startsWith('{{') && part.endsWith('}}')) {
      const m = part.match(VAR_ROOT_NAME_REGEX);
      const varName = m ? m[1] : '';
      const scope = varName ? scopeByName.get(varName) : undefined;
      const cls =
        scope === 'input'
          ? 'var-token var-token--input'
          : scope === 'internal'
            ? 'var-token var-token--internal'
            : scope === 'output'
              ? 'var-token var-token--output'
              : 'var-token var-token--unknown';
      return (
        <mark key={idx} className={cls}>
          {part}
        </mark>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

interface AutocompleteTrigger {
  startIndex: number;
  endIndex: number;
  query: string;
}

function detectTrigger(value: string, caretPos: number): AutocompleteTrigger | null {
  if (caretPos < 2) return null;
  const before = value.slice(0, caretPos);
  const match = before.match(OPEN_TRIGGER_REGEX);
  if (!match) return null;
  return {
    startIndex: caretPos - match[0].length,
    endIndex: caretPos,
    query: match[1] ?? '',
  };
}

interface DropdownPos {
  top: number;
  left: number;
  width: number;
  openUpward: boolean;
}

interface BaseProps {
  id?: string;
  value: string;
  onChangeValue: (next: string) => void;
  variables: AutocompleteVariable[];
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  style?: CSSProperties;
  ariaLabel?: string;
}

interface VariableInputProps extends BaseProps {
  type?: string;
}

interface VariableTextareaProps extends BaseProps {
  rows?: number;
  textareaRef?: MutableRefObject<HTMLTextAreaElement | null>;
  onScrollSync?: (el: HTMLTextAreaElement) => void;
  spellCheck?: boolean;
  dark?: boolean;
}

function useVariableAutocomplete(
  value: string,
  onChangeValue: (next: string) => void,
  variables: AutocompleteVariable[],
  elRef: RefObject<HTMLInputElement | HTMLTextAreaElement | null>
) {
  const [trigger, setTrigger] = useState<AutocompleteTrigger | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [dropdownPos, setDropdownPos] = useState<DropdownPos | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const filteredVars = useMemo(() => {
    const valid = variables.filter((v) => v.name.trim().length > 0);
    if (!trigger) return [];
    const q = trigger.query.trim().toLowerCase();
    if (!q) return valid;
    const starts = valid.filter((v) => v.name.toLowerCase().startsWith(q));
    const contains = valid.filter(
      (v) => !v.name.toLowerCase().startsWith(q) && v.name.toLowerCase().includes(q)
    );
    return [...starts, ...contains];
  }, [variables, trigger]);

  useEffect(() => {
    setActiveIndex(0);
  }, [trigger?.query, filteredVars.length]);

  const updateDropdownPosition = () => {
    const el = elRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const dropdownHeight = 240;
    const openUpward = spaceBelow < dropdownHeight && rect.top > dropdownHeight;
    const width = Math.max(rect.width, 280);
    const maxLeft = Math.max(8, window.innerWidth - width - 8);
    setDropdownPos({
      top: openUpward ? rect.top - 4 : rect.bottom + 4,
      left: Math.min(rect.left, maxLeft),
      width: Math.min(width, 380),
      openUpward,
    });
  };

  useEffect(() => {
    if (!trigger) {
      setDropdownPos(null);
      return;
    }
    updateDropdownPosition();
    const onScrollOrResize = () => updateDropdownPosition();
    window.addEventListener('resize', onScrollOrResize);
    window.addEventListener('scroll', onScrollOrResize, true);
    return () => {
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('scroll', onScrollOrResize, true);
    };
  }, [trigger]);

  useEffect(() => {
    if (!trigger || !listRef.current) return;
    const activeEl = listRef.current.querySelector<HTMLElement>('[data-active="true"]');
    if (activeEl) {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }, [activeIndex, trigger]);

  const evaluateAtCaret = (nextVal: string, caret: number | null) => {
    if (caret == null) {
      setTrigger(null);
      return;
    }
    const detected = detectTrigger(nextVal, caret);
    setTrigger(detected);
  };

  const insertVariable = (varItem: AutocompleteVariable) => {
    if (!trigger) return;
    const cleanName = varItem.name.trim();
    const before = value.slice(0, trigger.startIndex);
    const afterRaw = value.slice(trigger.endIndex);
    const alreadyClosed = afterRaw.startsWith('}}');
    const after = alreadyClosed ? afterRaw.slice(2) : afterRaw;
    const inserted = `{{${cleanName}}}`;
    const nextValue = `${before}${inserted}${after}`;
    const nextCaret = before.length + inserted.length;

    onChangeValue(nextValue);
    setTrigger(null);

    requestAnimationFrame(() => {
      const el = elRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(nextCaret, nextCaret);
      }
    });
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (!trigger) return;

    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setTrigger(null);
      return;
    }

    if (filteredVars.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % filteredVars.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + filteredVars.length) % filteredVars.length);
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      const chosen = filteredVars[activeIndex] ?? filteredVars[0];
      if (chosen) insertVariable(chosen);
    }
  };

  const dropdownPortal =
    trigger && dropdownPos
      ? createPortal(
          <div
            className="var-autocomplete-menu"
            style={{
              position: 'fixed',
              top: dropdownPos.top,
              left: dropdownPos.left,
              width: dropdownPos.width,
              transform: dropdownPos.openUpward ? 'translateY(-100%)' : undefined,
              zIndex: 3000,
            }}
            onMouseDown={(e) => e.preventDefault()}
          >
            <div className="var-autocomplete-header">
              <span>Variáveis do Fluxo ({filteredVars.length})</span>
              <span className="var-autocomplete-hint">↑↓ • Enter • Esc</span>
            </div>
            <div className="var-autocomplete-list" ref={listRef}>
              {filteredVars.length === 0 ? (
                <div className="var-autocomplete-empty">
                  {variables.length === 0
                    ? 'Nenhuma variável criada neste fluxo.'
                    : `Nenhuma variável corresponde a "${trigger.query}".`}
                </div>
              ) : (
                filteredVars.map((v, idx) => {
                  const isActive = idx === activeIndex;
                  const scopeShort =
                    v.scope === 'input' ? 'IN' : v.scope === 'internal' ? 'INT' : 'OUT';
                  const scopeCls =
                    v.scope === 'input'
                      ? 'flow-var-badge--input'
                      : v.scope === 'internal'
                        ? 'flow-var-badge--internal'
                        : 'flow-var-badge--output';
                  const previewVal = v.defaultValue
                    ? v.defaultValue.replace(/\s+/g, ' ').slice(0, 48)
                    : '';
                  return (
                    <button
                      key={v.id}
                      type="button"
                      data-active={isActive ? 'true' : 'false'}
                      className={`var-autocomplete-item ${isActive ? 'is-active' : ''}`}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        insertVariable(v);
                      }}
                    >
                      <div className="var-autocomplete-item-top">
                        <span className={`flow-var-badge ${scopeCls}`}>{scopeShort}</span>
                        <code className="var-autocomplete-name">{`{{${v.name}}}`}</code>
                        <span className="var-autocomplete-type">{v.valueType}</span>
                      </div>
                      {(v.description || previewVal) && (
                        <div className="var-autocomplete-meta">
                          {v.description || previewVal}
                        </div>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )
      : null;

  return {
    evaluateAtCaret,
    handleKeyDown,
    closeDropdown: () => setTrigger(null),
    dropdownPortal,
  };
}

export function VariableInput({
  id,
  value,
  onChangeValue,
  variables,
  placeholder,
  disabled,
  className = 'sei-input',
  style,
  type = 'text',
  ariaLabel,
}: VariableInputProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const backdropRef = useRef<HTMLDivElement | null>(null);

  const { evaluateAtCaret, handleKeyDown, closeDropdown, dropdownPortal } =
    useVariableAutocomplete(value, onChangeValue, variables, inputRef);

  const syncScroll = () => {
    if (inputRef.current && backdropRef.current) {
      backdropRef.current.scrollLeft = inputRef.current.scrollLeft;
    }
  };

  useLayoutEffect(() => {
    syncScroll();
  }, [value]);

  const hasHighlight = value.includes('{{');

  return (
    <div className="var-field-wrap var-field-wrap--input">
      {hasHighlight && (
        <div
          ref={backdropRef}
          aria-hidden="true"
          className={`${className} var-field-backdrop var-field-backdrop--input`}
          style={style}
        >
          {renderHighlightedVarText(value, variables)}
        </div>
      )}
      <input
        ref={inputRef}
        id={id}
        type={type}
        aria-label={ariaLabel}
        className={`${className} var-field-control ${hasHighlight ? 'var-field-control--transparent' : ''}`}
        style={style}
        value={value}
        placeholder={placeholder}
        disabled={disabled}
        onChange={(e) => {
          const next = e.target.value;
          onChangeValue(next);
          evaluateAtCaret(next, e.target.selectionStart);
          requestAnimationFrame(syncScroll);
        }}
        onClick={(e) => {
          evaluateAtCaret(e.currentTarget.value, e.currentTarget.selectionStart);
          syncScroll();
        }}
        onKeyUp={(e) => {
          if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Enter' && e.key !== 'Escape' && e.key !== 'Tab') {
            evaluateAtCaret(e.currentTarget.value, e.currentTarget.selectionStart);
          }
          syncScroll();
        }}
        onKeyDown={handleKeyDown}
        onScroll={syncScroll}
        onBlur={closeDropdown}
      />
      {dropdownPortal}
    </div>
  );
}

export function VariableTextarea({
  id,
  value,
  onChangeValue,
  variables,
  placeholder,
  disabled,
  className = 'sei-textarea',
  style,
  rows = 4,
  textareaRef: externalRef,
  onScrollSync,
  spellCheck,
  dark,
  ariaLabel,
}: VariableTextareaProps) {
  const internalRef = useRef<HTMLTextAreaElement | null>(null);
  const activeRef = externalRef ?? internalRef;
  const backdropRef = useRef<HTMLDivElement | null>(null);

  const { evaluateAtCaret, handleKeyDown, closeDropdown, dropdownPortal } =
    useVariableAutocomplete(value, onChangeValue, variables, activeRef);

  const syncScroll = () => {
    const ta = activeRef.current;
    if (!ta) return;
    if (backdropRef.current) {
      backdropRef.current.scrollTop = ta.scrollTop;
      backdropRef.current.scrollLeft = ta.scrollLeft;
    }
    if (onScrollSync) onScrollSync(ta);
  };

  useLayoutEffect(() => {
    syncScroll();
  }, [value]);

  const hasHighlight = value.includes('{{');

  return (
    <div className={`var-field-wrap var-field-wrap--textarea ${dark ? 'var-field-wrap--dark' : ''}`}>
      {hasHighlight && (
        <div
          ref={backdropRef}
          aria-hidden="true"
          className={`${className} var-field-backdrop var-field-backdrop--textarea`}
          style={style}
        >
          {renderHighlightedVarText(value, variables)}
          {value.endsWith('\n') ? '\u200b' : ''}
        </div>
      )}
      <textarea
        ref={activeRef}
        id={id}
        rows={rows}
        spellCheck={spellCheck}
        aria-label={ariaLabel}
        className={`${className} var-field-control ${hasHighlight ? 'var-field-control--transparent' : ''}`}
        style={style}
        value={value}
        placeholder={placeholder}
        disabled={disabled}
        onChange={(e) => {
          const next = e.target.value;
          onChangeValue(next);
          evaluateAtCaret(next, e.target.selectionStart);
          requestAnimationFrame(syncScroll);
        }}
        onClick={(e) => {
          evaluateAtCaret(e.currentTarget.value, e.currentTarget.selectionStart);
          syncScroll();
        }}
        onKeyUp={(e) => {
          if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Enter' && e.key !== 'Escape' && e.key !== 'Tab') {
            evaluateAtCaret(e.currentTarget.value, e.currentTarget.selectionStart);
          }
          syncScroll();
        }}
        onKeyDown={handleKeyDown}
        onScroll={syncScroll}
        onBlur={closeDropdown}
      />
      {dropdownPortal}
    </div>
  );
}
