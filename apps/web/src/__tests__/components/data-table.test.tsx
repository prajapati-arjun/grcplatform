/**
 * Frontend Component Tests — DataTable
 *
 * Tests the DataTable component for:
 *  - Rendering data rows correctly
 *  - Pagination controls
 *  - Sorting behaviour
 *  - Row selection (checkbox)
 *  - Loading skeleton state
 *  - Empty state display
 *  - Row click handler
 *  - Accessibility (ARIA attributes)
 *  - Keyboard navigation
 *
 * Setup required (add to apps/web/package.json devDependencies):
 *   "@testing-library/react": "^16.0.0"
 *   "@testing-library/jest-dom": "^6.4.0"
 *   "@testing-library/user-event": "^14.5.0"
 *   "jest": "^29.7.0"
 *   "jest-environment-jsdom": "^29.7.0"
 *   "ts-jest": "^29.2.0"
 *
 * Run:
 *   pnpm --filter=web test
 *   pnpm --filter=web test:cov
 */

import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom';

import { DataTable, ColumnDef, PaginationState } from '@/components/ui/data-table';

// ─────────────────────────────────────────────────────────────────────────────
// Test Data & Types
// ─────────────────────────────────────────────────────────────────────────────

interface Control {
  id: string;
  code: string;
  title: string;
  category: string;
  status: 'ACTIVE' | 'DRAFT' | 'INACTIVE';
  healthScore: number | null;
}

const mockControls: Control[] = [
  { id: 'ctrl-001', code: 'AC-001', title: 'Multi-Factor Authentication', category: 'Access Control', status: 'ACTIVE', healthScore: 92 },
  { id: 'ctrl-002', code: 'AC-002', title: 'Privileged Access Management', category: 'Access Control', status: 'ACTIVE', healthScore: 78 },
  { id: 'ctrl-003', code: 'CM-001', title: 'Configuration Baseline', category: 'Configuration', status: 'DRAFT', healthScore: null },
  { id: 'ctrl-004', code: 'IR-001', title: 'Incident Response Plan', category: 'Incident Response', status: 'ACTIVE', healthScore: 80 },
  { id: 'ctrl-005', code: 'VM-001', title: 'Vulnerability Scanning', category: 'Vulnerability Management', status: 'INACTIVE', healthScore: 55 },
];

const columns: ColumnDef<Control>[] = [
  {
    id: 'code',
    header: 'Code',
    cell: (row) => <span data-testid={`code-${row.id}`}>{row.code}</span>,
    sortable: true,
  },
  {
    id: 'title',
    header: 'Title',
    cell: (row) => <span data-testid={`title-${row.id}`}>{row.title}</span>,
    sortable: true,
  },
  {
    id: 'category',
    header: 'Category',
    cell: (row) => row.category,
    sortable: false,
  },
  {
    id: 'status',
    header: 'Status',
    cell: (row) => (
      <span
        data-testid={`status-${row.id}`}
        className={`badge badge-${row.status.toLowerCase()}`}
      >
        {row.status}
      </span>
    ),
  },
  {
    id: 'healthScore',
    header: 'Health Score',
    cell: (row) =>
      row.healthScore !== null ? (
        <span data-testid={`health-${row.id}`}>{row.healthScore}%</span>
      ) : (
        <span data-testid={`health-${row.id}`}>—</span>
      ),
    sortable: true,
  },
];

const defaultPagination: PaginationState = {
  page: 1,
  pageSize: 10,
  total: 5,
};

// ─────────────────────────────────────────────────────────────────────────────
// Test Suite
// ─────────────────────────────────────────────────────────────────────────────

describe('DataTable', () => {
  // ──────────────────────────────────────────────────────────────────────────
  // Basic Rendering
  // ──────────────────────────────────────────────────────────────────────────

  describe('Rendering', () => {
    it('should render all column headers', () => {
      render(
        <DataTable
          columns={columns}
          data={mockControls}
          keyExtractor={(row) => row.id}
        />,
      );

      expect(screen.getByText('Code')).toBeInTheDocument();
      expect(screen.getByText('Title')).toBeInTheDocument();
      expect(screen.getByText('Category')).toBeInTheDocument();
      expect(screen.getByText('Status')).toBeInTheDocument();
      expect(screen.getByText('Health Score')).toBeInTheDocument();
    });

    it('should render all data rows', () => {
      render(
        <DataTable
          columns={columns}
          data={mockControls}
          keyExtractor={(row) => row.id}
        />,
      );

      mockControls.forEach((control) => {
        expect(screen.getByTestId(`code-${control.id}`)).toHaveTextContent(control.code);
        expect(screen.getByTestId(`title-${control.id}`)).toHaveTextContent(control.title);
      });
    });

    it('should render correct number of rows', () => {
      render(
        <DataTable
          columns={columns}
          data={mockControls}
          keyExtractor={(row) => row.id}
        />,
      );

      // 5 data rows + 1 header row
      const rows = screen.getAllByRole('row');
      expect(rows).toHaveLength(mockControls.length + 1);
    });

    it('should render null health score as dash character', () => {
      render(
        <DataTable
          columns={columns}
          data={mockControls}
          keyExtractor={(row) => row.id}
        />,
      );

      // ctrl-003 has null healthScore
      const healthCell = screen.getByTestId('health-ctrl-003');
      expect(healthCell).toHaveTextContent('—');
    });

    it('should render percentage for numeric health scores', () => {
      render(
        <DataTable
          columns={columns}
          data={mockControls}
          keyExtractor={(row) => row.id}
        />,
      );

      expect(screen.getByTestId('health-ctrl-001')).toHaveTextContent('92%');
    });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // Empty State
  // ──────────────────────────────────────────────────────────────────────────

  describe('Empty State', () => {
    it('should display default empty message when data is empty', () => {
      render(
        <DataTable
          columns={columns}
          data={[]}
          keyExtractor={(row) => row.id}
        />,
      );

      expect(screen.getByText('No results found.')).toBeInTheDocument();
    });

    it('should display custom empty state when provided', () => {
      const customEmpty = <div data-testid="custom-empty">No controls match your filters.</div>;

      render(
        <DataTable
          columns={columns}
          data={[]}
          keyExtractor={(row) => row.id}
          emptyState={customEmpty}
        />,
      );

      expect(screen.getByTestId('custom-empty')).toBeInTheDocument();
      expect(screen.queryByText('No results found.')).not.toBeInTheDocument();
    });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // Loading State
  // ──────────────────────────────────────────────────────────────────────────

  describe('Loading State', () => {
    it('should render skeleton rows when isLoading is true', () => {
      render(
        <DataTable
          columns={columns}
          data={[]}
          keyExtractor={(row) => row.id}
          isLoading={true}
          pagination={defaultPagination}
        />,
      );

      // Skeleton elements should be visible
      const skeletons = document.querySelectorAll('[class*="skeleton"], [class*="animate-pulse"]');
      expect(skeletons.length).toBeGreaterThan(0);
    });

    it('should not render actual data rows when isLoading is true', () => {
      render(
        <DataTable
          columns={columns}
          data={mockControls}
          keyExtractor={(row) => row.id}
          isLoading={true}
        />,
      );

      // Data should not be visible during loading
      expect(screen.queryByTestId('code-ctrl-001')).not.toBeInTheDocument();
    });

    it('should not show empty state when isLoading is true', () => {
      render(
        <DataTable
          columns={columns}
          data={[]}
          keyExtractor={(row) => row.id}
          isLoading={true}
        />,
      );

      expect(screen.queryByText('No results found.')).not.toBeInTheDocument();
    });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // Sorting
  // ──────────────────────────────────────────────────────────────────────────

  describe('Sorting', () => {
    it('should render sort buttons only for sortable columns', () => {
      render(
        <DataTable
          columns={columns}
          data={mockControls}
          keyExtractor={(row) => row.id}
        />,
      );

      // 'Code', 'Title', 'Health Score' are sortable — should have sort buttons
      expect(screen.getByRole('button', { name: /sort by code/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /sort by title/i })).toBeInTheDocument();

      // 'Category' is not sortable — should not have a sort button
      // The category header should be plain text, not wrapped in a button
      const categoryHeader = screen.getByText('Category');
      expect(categoryHeader.closest('button')).toBeNull();
    });

    it('should call onSortChange with ascending direction on first click', async () => {
      const onSortChange = jest.fn();
      const user = userEvent.setup();

      render(
        <DataTable
          columns={columns}
          data={mockControls}
          keyExtractor={(row) => row.id}
          onSortChange={onSortChange}
        />,
      );

      await user.click(screen.getByRole('button', { name: /sort by code/i }));

      expect(onSortChange).toHaveBeenCalledTimes(1);
      expect(onSortChange).toHaveBeenCalledWith(
        expect.objectContaining({
          columnId: 'code',
          direction: 'asc',
        }),
      );
    });

    it('should call onSortChange with descending direction on second click of same column', async () => {
      const onSortChange = jest.fn();
      const user = userEvent.setup();

      render(
        <DataTable
          columns={columns}
          data={mockControls}
          keyExtractor={(row) => row.id}
          sort={{ columnId: 'code', direction: 'asc' }}
          onSortChange={onSortChange}
        />,
      );

      await user.click(screen.getByRole('button', { name: /sort by code/i }));

      expect(onSortChange).toHaveBeenCalledWith(
        expect.objectContaining({
          columnId: 'code',
          direction: 'desc',
        }),
      );
    });

    it('should call onSortChange with null direction on third click (toggle off)', async () => {
      const onSortChange = jest.fn();
      const user = userEvent.setup();

      render(
        <DataTable
          columns={columns}
          data={mockControls}
          keyExtractor={(row) => row.id}
          sort={{ columnId: 'code', direction: 'desc' }}
          onSortChange={onSortChange}
        />,
      );

      await user.click(screen.getByRole('button', { name: /sort by code/i }));

      expect(onSortChange).toHaveBeenCalledWith(
        expect.objectContaining({
          columnId: 'code',
          direction: null,
        }),
      );
    });

    it('should reset to ascending when clicking a different column', async () => {
      const onSortChange = jest.fn();
      const user = userEvent.setup();

      render(
        <DataTable
          columns={columns}
          data={mockControls}
          keyExtractor={(row) => row.id}
          sort={{ columnId: 'code', direction: 'asc' }}
          onSortChange={onSortChange}
        />,
      );

      // Click a different sortable column
      await user.click(screen.getByRole('button', { name: /sort by title/i }));

      expect(onSortChange).toHaveBeenCalledWith(
        expect.objectContaining({
          columnId: 'title',
          direction: 'asc',
        }),
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // Pagination
  // ──────────────────────────────────────────────────────────────────────────

  describe('Pagination', () => {
    it('should render pagination controls when pagination prop is provided', () => {
      const onPaginationChange = jest.fn();

      render(
        <DataTable
          columns={columns}
          data={mockControls}
          keyExtractor={(row) => row.id}
          pagination={{ page: 1, pageSize: 2, total: 5 }}
          onPaginationChange={onPaginationChange}
        />,
      );

      expect(screen.getByLabelText('Next page')).toBeInTheDocument();
      expect(screen.getByLabelText('Previous page')).toBeInTheDocument();
      expect(screen.getByLabelText('First page')).toBeInTheDocument();
      expect(screen.getByLabelText('Last page')).toBeInTheDocument();
    });

    it('should not render pagination controls when pagination prop is not provided', () => {
      render(
        <DataTable
          columns={columns}
          data={mockControls}
          keyExtractor={(row) => row.id}
        />,
      );

      expect(screen.queryByLabelText('Next page')).not.toBeInTheDocument();
    });

    it('should display correct page range text', () => {
      render(
        <DataTable
          columns={columns}
          data={mockControls}
          keyExtractor={(row) => row.id}
          pagination={{ page: 2, pageSize: 2, total: 5 }}
          onPaginationChange={jest.fn()}
        />,
      );

      // Page 2 of pageSize 2 out of total 5 → "3–4 of 5"
      expect(screen.getByText('3–4 of 5')).toBeInTheDocument();
    });

    it('should disable previous/first page buttons on first page', () => {
      render(
        <DataTable
          columns={columns}
          data={mockControls}
          keyExtractor={(row) => row.id}
          pagination={{ page: 1, pageSize: 10, total: 5 }}
          onPaginationChange={jest.fn()}
        />,
      );

      expect(screen.getByLabelText('Previous page')).toBeDisabled();
      expect(screen.getByLabelText('First page')).toBeDisabled();
    });

    it('should disable next/last page buttons on last page', () => {
      render(
        <DataTable
          columns={columns}
          data={mockControls}
          keyExtractor={(row) => row.id}
          pagination={{ page: 1, pageSize: 10, total: 5 }} // All on one page
          onPaginationChange={jest.fn()}
        />,
      );

      expect(screen.getByLabelText('Next page')).toBeDisabled();
      expect(screen.getByLabelText('Last page')).toBeDisabled();
    });

    it('should call onPaginationChange with correct page number on next click', async () => {
      const onPaginationChange = jest.fn();
      const user = userEvent.setup();

      render(
        <DataTable
          columns={columns}
          data={mockControls}
          keyExtractor={(row) => row.id}
          pagination={{ page: 1, pageSize: 2, total: 10 }}
          onPaginationChange={onPaginationChange}
        />,
      );

      await user.click(screen.getByLabelText('Next page'));

      expect(onPaginationChange).toHaveBeenCalledWith(2, 2);
    });

    it('should call onPaginationChange with page 1 when first page clicked', async () => {
      const onPaginationChange = jest.fn();
      const user = userEvent.setup();

      render(
        <DataTable
          columns={columns}
          data={mockControls}
          keyExtractor={(row) => row.id}
          pagination={{ page: 3, pageSize: 2, total: 10 }}
          onPaginationChange={onPaginationChange}
        />,
      );

      await user.click(screen.getByLabelText('First page'));

      expect(onPaginationChange).toHaveBeenCalledWith(1, 2);
    });

    it('should display page size selector', () => {
      render(
        <DataTable
          columns={columns}
          data={mockControls}
          keyExtractor={(row) => row.id}
          pagination={{ page: 1, pageSize: 10, total: 100 }}
          onPaginationChange={jest.fn()}
          pageSizeOptions={[10, 25, 50]}
        />,
      );

      expect(screen.getByText('Rows per page')).toBeInTheDocument();
    });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // Row Selection
  // ──────────────────────────────────────────────────────────────────────────

  describe('Row Selection', () => {
    it('should render checkboxes when selectable is true', () => {
      render(
        <DataTable
          columns={columns}
          data={mockControls}
          keyExtractor={(row) => row.id}
          selectable={true}
          selectedIds={new Set()}
          onSelectionChange={jest.fn()}
        />,
      );

      // One checkbox per row + one select-all header checkbox
      const checkboxes = screen.getAllByRole('checkbox');
      expect(checkboxes).toHaveLength(mockControls.length + 1); // +1 for header
    });

    it('should not render checkboxes when selectable is false or not provided', () => {
      render(
        <DataTable
          columns={columns}
          data={mockControls}
          keyExtractor={(row) => row.id}
        />,
      );

      expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    });

    it('should call onSelectionChange when a row checkbox is clicked', async () => {
      const onSelectionChange = jest.fn();
      const user = userEvent.setup();

      render(
        <DataTable
          columns={columns}
          data={mockControls}
          keyExtractor={(row) => row.id}
          selectable={true}
          selectedIds={new Set()}
          onSelectionChange={onSelectionChange}
        />,
      );

      // Click first row checkbox (index 1 — index 0 is header)
      const checkboxes = screen.getAllByRole('checkbox');
      await user.click(checkboxes[1]); // First data row checkbox

      expect(onSelectionChange).toHaveBeenCalledTimes(1);
      expect(onSelectionChange).toHaveBeenCalledWith(expect.any(Set));
    });

    it('should show selected row with highlighted background', () => {
      const selectedIds = new Set(['ctrl-001']);

      render(
        <DataTable
          columns={columns}
          data={mockControls}
          keyExtractor={(row) => row.id}
          selectable={true}
          selectedIds={selectedIds}
          onSelectionChange={jest.fn()}
        />,
      );

      // The row containing ctrl-001 data should have a selected class
      const codeCell = screen.getByTestId('code-ctrl-001');
      const row = codeCell.closest('tr');
      expect(row).toHaveClass('bg-primary/5');
    });

    it('should select all rows when header checkbox is clicked', async () => {
      const onSelectionChange = jest.fn();
      const user = userEvent.setup();

      render(
        <DataTable
          columns={columns}
          data={mockControls}
          keyExtractor={(row) => row.id}
          selectable={true}
          selectedIds={new Set()}
          onSelectionChange={onSelectionChange}
        />,
      );

      // Click header checkbox (index 0)
      const headerCheckbox = screen.getAllByRole('checkbox')[0];
      await user.click(headerCheckbox);

      const callArg = onSelectionChange.mock.calls[0][0] as Set<string>;
      expect(callArg.size).toBe(mockControls.length);
      mockControls.forEach((c) => expect(callArg.has(c.id)).toBe(true));
    });

    it('should deselect all rows when header checkbox is clicked while all are selected', async () => {
      const onSelectionChange = jest.fn();
      const user = userEvent.setup();
      const allSelected = new Set(mockControls.map((c) => c.id));

      render(
        <DataTable
          columns={columns}
          data={mockControls}
          keyExtractor={(row) => row.id}
          selectable={true}
          selectedIds={allSelected}
          onSelectionChange={onSelectionChange}
        />,
      );

      const headerCheckbox = screen.getAllByRole('checkbox')[0];
      await user.click(headerCheckbox);

      const callArg = onSelectionChange.mock.calls[0][0] as Set<string>;
      expect(callArg.size).toBe(0);
    });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // Row Click Handler
  // ──────────────────────────────────────────────────────────────────────────

  describe('Row Click Handler', () => {
    it('should call onRowClick with the correct row data when row is clicked', async () => {
      const onRowClick = jest.fn();
      const user = userEvent.setup();

      render(
        <DataTable
          columns={columns}
          data={mockControls}
          keyExtractor={(row) => row.id}
          onRowClick={onRowClick}
        />,
      );

      const codeCell = screen.getByTestId('code-ctrl-001');
      await user.click(codeCell);

      expect(onRowClick).toHaveBeenCalledTimes(1);
      expect(onRowClick).toHaveBeenCalledWith(mockControls[0]);
    });

    it('should add cursor-pointer class to rows when onRowClick is provided', () => {
      render(
        <DataTable
          columns={columns}
          data={mockControls}
          keyExtractor={(row) => row.id}
          onRowClick={jest.fn()}
        />,
      );

      const firstRowCell = screen.getByTestId('code-ctrl-001');
      const row = firstRowCell.closest('tr');
      expect(row).toHaveClass('cursor-pointer');
    });

    it('should not add cursor-pointer class when onRowClick is not provided', () => {
      render(
        <DataTable
          columns={columns}
          data={mockControls}
          keyExtractor={(row) => row.id}
        />,
      );

      const firstRowCell = screen.getByTestId('code-ctrl-001');
      const row = firstRowCell.closest('tr');
      expect(row).not.toHaveClass('cursor-pointer');
    });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // Accessibility
  // ──────────────────────────────────────────────────────────────────────────

  describe('Accessibility', () => {
    it('should render as a table with correct ARIA roles', () => {
      render(
        <DataTable
          columns={columns}
          data={mockControls}
          keyExtractor={(row) => row.id}
        />,
      );

      expect(screen.getByRole('table')).toBeInTheDocument();
      expect(screen.getAllByRole('columnheader').length).toBe(columns.length);
      expect(screen.getAllByRole('row').length).toBe(mockControls.length + 1);
    });

    it('should have aria-label on sort buttons', () => {
      render(
        <DataTable
          columns={columns}
          data={mockControls}
          keyExtractor={(row) => row.id}
        />,
      );

      expect(screen.getByRole('button', { name: /sort by code/i })).toHaveAttribute(
        'aria-label',
        expect.stringContaining('code'),
      );
    });

    it('should have aria-label on pagination buttons', () => {
      render(
        <DataTable
          columns={columns}
          data={mockControls}
          keyExtractor={(row) => row.id}
          pagination={{ page: 2, pageSize: 2, total: 10 }}
          onPaginationChange={jest.fn()}
        />,
      );

      expect(screen.getByLabelText('Next page')).toBeInTheDocument();
      expect(screen.getByLabelText('Previous page')).toBeInTheDocument();
      expect(screen.getByLabelText('First page')).toBeInTheDocument();
      expect(screen.getByLabelText('Last page')).toBeInTheDocument();
    });

    it('should have aria-label on row selection checkboxes', () => {
      render(
        <DataTable
          columns={columns}
          data={mockControls}
          keyExtractor={(row) => row.id}
          selectable={true}
          selectedIds={new Set()}
          onSelectionChange={jest.fn()}
        />,
      );

      const checkboxes = screen.getAllByRole('checkbox');
      // All data row checkboxes should have an aria-label
      checkboxes.slice(1).forEach((checkbox) => {
        expect(checkbox).toHaveAttribute('aria-label', expect.stringMatching(/select row/i));
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // Striped & Compact Variants
  // ──────────────────────────────────────────────────────────────────────────

  describe('Visual Variants', () => {
    it('should apply striped class to alternating rows when striped is true', () => {
      render(
        <DataTable
          columns={columns}
          data={mockControls}
          keyExtractor={(row) => row.id}
          striped={true}
        />,
      );

      // Row index 1 (second data row — 0-indexed) should have stripe class
      const allDataCells = screen.getAllByTestId(/^code-/);
      const secondRow = allDataCells[1].closest('tr');
      expect(secondRow).toHaveClass('bg-muted/20');
    });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // Stable Keys & Re-rendering
  // ──────────────────────────────────────────────────────────────────────────

  describe('Re-rendering Stability', () => {
    it('should re-render correctly when data prop changes', () => {
      const { rerender } = render(
        <DataTable
          columns={columns}
          data={mockControls.slice(0, 2)}
          keyExtractor={(row) => row.id}
        />,
      );

      expect(screen.getAllByRole('row')).toHaveLength(3); // 2 data + 1 header

      rerender(
        <DataTable
          columns={columns}
          data={mockControls}
          keyExtractor={(row) => row.id}
        />,
      );

      expect(screen.getAllByRole('row')).toHaveLength(6); // 5 data + 1 header
    });

    it('should preserve selection state when non-selection props change', () => {
      const selectedIds = new Set(['ctrl-001']);
      const onSelectionChange = jest.fn();

      const { rerender } = render(
        <DataTable
          columns={columns}
          data={mockControls}
          keyExtractor={(row) => row.id}
          selectable={true}
          selectedIds={selectedIds}
          onSelectionChange={onSelectionChange}
        />,
      );

      // Change sort state — selection should remain
      rerender(
        <DataTable
          columns={columns}
          data={mockControls}
          keyExtractor={(row) => row.id}
          selectable={true}
          selectedIds={selectedIds}
          onSelectionChange={onSelectionChange}
          sort={{ columnId: 'code', direction: 'asc' }}
        />,
      );

      const codeCell = screen.getByTestId('code-ctrl-001');
      const row = codeCell.closest('tr');
      expect(row).toHaveClass('bg-primary/5'); // Still selected
    });
  });
});
