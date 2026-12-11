import { useEffect, useRef } from 'react';
import * as echarts from 'echarts';
import { useWorkspace } from '@/context/WorkspaceContext';

export function EChartBox({
  option,
  className = 'h-60 w-full',
}: {
  option: echarts.EChartsOption;
  className?: string;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const { theme } = useWorkspace();

  useEffect(() => {
    if (!containerRef.current) return;
    if (chartRef.current) {
      chartRef.current.dispose();
    }
    const instance = echarts.init(containerRef.current, theme === 'dark' ? 'dark' : undefined);
    chartRef.current = instance;

    const ro = new ResizeObserver(() => {
      instance.resize();
    });
    ro.observe(containerRef.current);

    return () => {
      ro.disconnect();
      instance.dispose();
      chartRef.current = null;
    };
  }, [theme]);

  useEffect(() => {
    if (!chartRef.current) return;
    chartRef.current.setOption(
      {
        backgroundColor: 'transparent',
        ...option,
      },
      true,
    );
  }, [option, theme]);

  return <div ref={containerRef} className={className} />;
}
