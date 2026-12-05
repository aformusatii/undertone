import type { FolderTree as FolderTreeData } from '@app/shared';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ChevronRight, Folder } from 'lucide-react';
import { Fragment, useState } from 'react';
import { cn } from '@/lib/utils.ts';
import { folderTreeQueryOptions } from '../api/files.queries.ts';

/**
 * The expandable folder tree under "Files" in the desktop sidebar (T039).
 * It is built from the real folder structure and every node links to its URL.
 */

function FolderNode({ node, depth }: { node: FolderTreeData; depth: number }) {
  const [expanded, setExpanded] = useState(false);
  const children = node.children ?? [];
  const hasChildren = children.length > 0;

  return (
    <div>
      <div
        className="flex items-center gap-0.5 rounded-md pr-2 hover:bg-selection"
        style={{ paddingLeft: `${depth * 12}px` }}
      >
        {hasChildren ? (
          <button
            type="button"
            aria-label={`${expanded ? 'Collapse' : 'Expand'} ${node.name}`}
            aria-expanded={expanded}
            onClick={() => setExpanded((value) => !value)}
            className="flex size-5 shrink-0 items-center justify-center rounded text-text-muted hover:text-text"
          >
            <ChevronRight
              className={cn('size-3.5 transition-transform', expanded && 'rotate-90')}
              aria-hidden="true"
            />
          </button>
        ) : (
          <span className="size-5 shrink-0" />
        )}
        <Link
          to="/files/$"
          params={{ _splat: node.path }}
          className="flex min-w-0 flex-1 items-center gap-1.5 py-1 text-xs text-text-muted no-underline hover:text-text data-[status=active]:text-brand"
        >
          <Folder className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">{node.name}</span>
        </Link>
      </div>

      {expanded && hasChildren ? (
        <div>
          {children.map((child) => (
            <Fragment key={child.path}>
              <FolderNode node={child} depth={depth + 1} />
            </Fragment>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function FolderTree() {
  const { data, isError } = useQuery(folderTreeQueryOptions);
  const children = data?.children ?? [];
  if (isError || children.length === 0) return null;

  return (
    <div data-testid="folder-tree" className="mt-1 mb-1 flex flex-col gap-0.5">
      {children.map((child) => (
        <FolderNode key={child.path} node={child} depth={0} />
      ))}
    </div>
  );
}
