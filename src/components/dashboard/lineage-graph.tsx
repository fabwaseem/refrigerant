"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  Position,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import dagre from "@dagrejs/dagre";
import "@xyflow/react/dist/style.css";
import { ArrowUpRight, Flame, Container as ContainerIcon, ClipboardList } from "lucide-react";
/**
 * Declared here rather than imported from the seeded module: the graph is fed by
 * `containerLineageGraph`, and depending on a demo fixture for the shape of live data
 * is how the fixture outlives its usefulness.
 */
export type LineageNode = {
  id: string;
  kind: "recovery" | "container" | "shipment" | "destruction";
  label: string;
  sublabel: string;
  quantity: number;
  href?: string;
};

export type LineageEdge = {
  id: string;
  source: string;
  target: string;
  quantity: number;
};
import { formatKg } from "@/lib/format";
import { cn } from "@/lib/utils";

const NODE_WIDTH = 190;
const NODE_HEIGHT = 62;

type LineageNodeData = LineageNode & { focused: boolean; [key: string]: unknown };
type FlowNode = Node<LineageNodeData, "lineage">;

/**
 * Interactive lineage DAG (UI/UX Spec §17).
 *
 * Laid out left-to-right with dagre so the graph reads in the direction the
 * material actually moved: recovery events on the left, the destruction batch
 * on the right. Clicking a node opens the underlying record.
 */
export function LineageGraph(props: {
  nodes: LineageNode[];
  edges: LineageEdge[];
  /** The container this view is anchored to — highlighted in the graph. */
  focusId: string;
  className?: string;
}) {
  // Provider is required so the inner component can force node measurement.
  return (
    <ReactFlowProvider>
      <LineageFlow {...props} />
    </ReactFlowProvider>
  );
}

function LineageFlow({
  nodes,
  edges,
  focusId,
  className,
}: {
  nodes: LineageNode[];
  edges: LineageEdge[];
  focusId: string;
  className?: string;
}) {
  const [selected, setSelected] = useState<LineageNode | null>(null);

  const { flowNodes, flowEdges } = useMemo(() => {
    const graph = new dagre.graphlib.Graph();
    graph.setDefaultEdgeLabel(() => ({}));
    graph.setGraph({ rankdir: "LR", nodesep: 18, ranksep: 90, marginx: 16, marginy: 16 });

    for (const node of nodes) {
      graph.setNode(node.id, { width: NODE_WIDTH, height: NODE_HEIGHT });
    }
    // Only lay out edges whose endpoints both exist, or dagre throws.
    const known = new Set(nodes.map((n) => n.id));
    const usable = edges.filter((e) => known.has(e.source) && known.has(e.target));
    for (const edge of usable) graph.setEdge(edge.source, edge.target);

    dagre.layout(graph);

    const laidOut: FlowNode[] = nodes.map((node) => {
      const position = graph.node(node.id);
      return {
        id: node.id,
        type: "lineage" as const,
        position: {
          x: (position?.x ?? 0) - NODE_WIDTH / 2,
          y: (position?.y ?? 0) - NODE_HEIGHT / 2,
        },
        // Declared up front so the first paint is already laid out correctly.
        // Note: do NOT also set `measured` here — React Flow derives handle
        // bounds during its own measurement pass, and short-circuiting that
        // leaves edges with nowhere to attach.
        width: NODE_WIDTH,
        height: NODE_HEIGHT,
        data: { ...node, focused: node.id === focusId },
      };
    });

    const styled: Edge[] = usable.map((edge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      label: `${formatKg(edge.quantity)} kg`,
      labelShowBg: true,
      animated: false,
      style: { strokeWidth: 1.25 },
      labelStyle: {
        fontSize: 10,
        fontFamily: "var(--font-mono)",
        fill: "var(--muted-foreground)",
      },
      labelBgStyle: { fill: "var(--card)" },
      labelBgPadding: [4, 2] as [number, number],
      labelBgBorderRadius: 3,
    }));

    return { flowNodes: laidOut, flowEdges: styled };
  }, [nodes, edges, focusId]);

  return (
    <div className={cn("relative", className)}>
      <div className="h-[440px] w-full overflow-hidden rounded-xl border bg-card">
        <ReactFlow
          nodes={flowNodes}
          edges={flowEdges}
          nodeTypes={NODE_TYPES}
          fitView
          fitViewOptions={{ padding: 0.18 }}
          minZoom={0.25}
          maxZoom={1.6}
          proOptions={{ hideAttribution: true }}
          nodesDraggable={false}
          nodesConnectable={false}
          onNodeClick={(_, node) => setSelected(node.data as LineageNode)}
          onPaneClick={() => setSelected(null)}
        >
          <Background
            variant={BackgroundVariant.Dots}
            gap={20}
            size={1}
            className="text-border"
          />
          <Controls
            showInteractive={false}
            className="rounded-lg border bg-card [&>button]:border-border [&>button]:bg-card [&>button]:text-foreground [&>button:hover]:bg-accent"
          />
        </ReactFlow>
      </div>

      {/* Inspector — spec §17 requires quantity, date, source and evidence on click */}
      {selected ? (
        <div className="absolute top-4 right-4 w-64 rounded-xl border bg-popover p-4 shadow-lg">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="font-mono text-[13px] font-medium">{selected.label}</p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                {selected.sublabel}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="text-[16px] leading-none text-muted-foreground hover:text-foreground"
              aria-label="Close"
            >
              ×
            </button>
          </div>

          <p className="mt-3 font-mono text-[20px] tracking-tight tabular-nums">
            {formatKg(selected.quantity)}
            <span className="ml-1 text-[12px] text-muted-foreground">kg</span>
          </p>

          {selected.href ? (
            <Link
              href={selected.href}
              className="mt-3 inline-flex items-center gap-1 text-[12px] font-medium underline-offset-4 hover:underline"
            >
              Open record
              <ArrowUpRight className="size-3" strokeWidth={1.5} />
            </Link>
          ) : null}
        </div>
      ) : null}

      <p className="mt-2 text-[11px] text-muted-foreground">
        Click any node to inspect it. Edge labels show the quantity moved along
        that edge.
      </p>
    </div>
  );
}

/* -------------------------------------------------------------------------- */

const KIND_STYLE = {
  recovery: {
    icon: ClipboardList,
    ring: "ring-info/30",
    bg: "bg-info-muted",
    text: "text-info",
  },
  container: {
    icon: ContainerIcon,
    ring: "ring-border",
    bg: "bg-card",
    text: "text-muted-foreground",
  },
  shipment: {
    icon: ContainerIcon,
    ring: "ring-border",
    bg: "bg-card",
    text: "text-muted-foreground",
  },
  destruction: {
    icon: Flame,
    ring: "ring-success/35",
    bg: "bg-success-muted",
    text: "text-success",
  },
} as const;

function LineageNodeCard({ data }: NodeProps<FlowNode>) {
  const style = KIND_STYLE[data.kind];
  const Icon = style.icon;

  return (
    <div
      className={cn(
        "flex w-[190px] items-center gap-2.5 rounded-lg px-3 py-2.5 ring-1 transition-shadow",
        style.bg,
        data.focused ? "ring-2 ring-foreground/60 shadow-md" : style.ring,
      )}
    >
      <Handle type="target" position={Position.Left} />
      <span className={cn("shrink-0", style.text)}>
        <Icon className="size-4" strokeWidth={1.5} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-mono text-[12px] font-medium">
          {data.label}
        </span>
        <span className="block truncate text-[10px] text-muted-foreground">
          {data.sublabel}
        </span>
      </span>
      <span className="shrink-0 font-mono text-[11px] tabular-nums">
        {formatKg(data.quantity)}
      </span>
      <Handle type="source" position={Position.Right} />
    </div>
  );
}

const NODE_TYPES = { lineage: LineageNodeCard };
