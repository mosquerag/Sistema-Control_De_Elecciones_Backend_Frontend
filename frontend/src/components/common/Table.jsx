import { useState } from "react";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight } from "lucide-react";

export default function Table({
  data = [],
  columns = [],
  showCheckbox = true,
  showExport = true,
  exportFilename = "export.csv",
  onRowClick = null,
  emptyState = null,
  defaultRowsPerPage = 10,
}) {
  const [selectedRows, setSelectedRows] = useState([]);
  const [sortConfig, setSortConfig] = useState({
    column: null,
    direction: "asc",
    customSort: null,
  });
  const [currentPage, setCurrentPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(defaultRowsPerPage);

  const { column: sortColumn, direction: sortDirection, customSort } = sortConfig;

  const sortedData = sortColumn
    ? [...data].sort((a, b) => {
        if (customSort) return customSort(a, b, sortDirection);
        const valA = (a[sortColumn] || "").toString().toLowerCase();
        const valB = (b[sortColumn] || "").toString().toLowerCase();
        if (valA === valB) return 0;
        return sortDirection === "asc"
          ? valA > valB ? 1 : -1
          : valA < valB ? 1 : -1;
      })
    : data;

  const validSelectedRows = selectedRows.filter((i) => i < sortedData.length);

  const totalPages = Math.ceil(sortedData.length / rowsPerPage);
  const safePage = Math.min(Math.max(1, currentPage), Math.max(1, totalPages));
  const paginatedData = sortedData.slice(
    (safePage - 1) * rowsPerPage,
    safePage * rowsPerPage,
  );
  const selectAll =
    paginatedData.length > 0 &&
    paginatedData.every((_, i) =>
      validSelectedRows.includes((safePage - 1) * rowsPerPage + i),
    );

  const handleSelectAll = () => {
    if (selectAll) {
      setSelectedRows(selectedRows.filter((i) => !paginatedData.some((_, p) => (safePage - 1) * rowsPerPage + p === i)));
    } else {
      const indices = paginatedData.map((_, i) => (safePage - 1) * rowsPerPage + i);
      setSelectedRows([...new Set([...validSelectedRows, ...indices])]);
    }
  };

  const handleRowSelect = (index) => {
    if (validSelectedRows.includes(index)) {
      setSelectedRows(validSelectedRows.filter((i) => i !== index));
    } else {
      setSelectedRows([...validSelectedRows, index]);
    }
  };

  const handleSort = (columnKey, customSort) => {
    const direction =
      sortColumn === columnKey && sortDirection === "asc" ? "desc" : "asc";
    setSortConfig({ column: columnKey, direction, customSort: customSort || null });
    setCurrentPage(1);
  };

  const exportCSV = () => {
    const headers = columns.map((col) => col.header);
    const rows =
      validSelectedRows.length > 0
        ? validSelectedRows.map((i) => sortedData[i])
        : sortedData;
    const csv = [
      headers.join(","),
      ...rows.map((row) =>
        columns
          .map((col) => {
            let value = col.exportValue
              ? col.exportValue(row)
              : row[col.key] || "";
            value = value.toString().replace(/"/g, '""');
            return `"${value}"`;
          })
          .join(","),
      ),
    ].join("\n");
    const blob = new Blob(["\uFEFF" + csv], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = exportFilename;
    a.click();
    URL.revokeObjectURL(url);
  };

  // ── Empty state ────────────────────────────────────────────────
  if (!data || data.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-lg p-12">
        {emptyState || (
          <div className="text-center">
            <p className="text-gray-500 dark:text-slate-400 text-lg font-semibold">
              {"No hay datos para mostrar"}
            </p>
          </div>
        )}
      </div>
    );
  }

  const getPageNumbers = () => {
    const pages = [];
    const delta = 2;
    const left = Math.max(1, safePage - delta);
    const right = Math.min(totalPages, safePage + delta);
    if (left > 1) {
      pages.push(1);
      if (left > 2) pages.push("...");
    }
    for (let i = left; i <= right; i++) pages.push(i);
    if (right < totalPages) {
      if (right < totalPages - 1) pages.push("...");
      pages.push(totalPages);
    }
    return pages;
  };

  return (
    <div
    className="p-1 w-full bg-white dark:bg-blue-900/50 divide-y divide-blue-200 dark:divide-blue-800 rounded-xl border border-blue-200 dark:border-blue-800 shadow-sm">
      {/* ── Botón exportar ──────────────────────────────────────── */}
      <div className="flex justify-between items-center mb-1">
        {showExport && (
          <button
            onClick={exportCSV}
            disabled={sortedData.length === 0}
            className="flex items-center gap-2 text-gray-700 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400 
            transition-colors duration-300 disabled:opacity-50 disabled:cursor-not-allowed" >
            <svg
              aria-hidden="true"
              xmlns="http://www.w3.org/2000/svg"
              width="32"
              height="32"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M14 3v4a1 1 0 0 0 1 1h4" />
              <path d="M11.5 21h-4.5a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2h7l5 5v5m-5 6h7m-3 -3l3 3l-3 3" />
            </svg>
            {"Exportar"}
          </button>
        )}
      </div>

      {/* ── Tabla ───────────────────────────────────────────────── */}
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead
            className="bg-white dark:bg-blue-900/10 divide-y divide-blue-200 dark:divide-blue-800 border-b border-blue-200 dark:border-blue-800" >
            <tr>
              {showCheckbox && (
                <th scope="col" className="rounded-l-lg p-1">
                  <input
                    type="checkbox"
                    checked={selectAll}
                    onChange={handleSelectAll}
                    aria-label={"Seleccionar todas las filas"}
                    className="w-5 h-5 accent-blue-600 cursor-pointer"
                  />
                </th>
              )}
              {columns.map((column, index) => (
                <th
                  scope="col"
                  key={column.key || index}
                  onClick={() =>
                    column.sortable !== false &&
                    handleSort(column.key, column.customSort)
                  }
                  className={`p-1 text-left font-bold transition-colors whitespace-nowrap text-gray-700 dark:text-slate-300
                    ${
                      column.sortable !== false
                        ? "cursor-pointer hover:text-blue-600 dark:hover:text-blue-400 select-none"
                        : ""
                    }
                    ${!showCheckbox && index === 0 ? "rounded-l-lg" : ""}
                    ${index === columns.length - 1 ? "rounded-r-lg" : ""}
                  `}
                >
                  {column.header}
                  {column.sortable !== false && sortColumn === column.key && (
                    <span className="ml-1 inline-flex align-middle" aria-hidden="true">
                      {sortDirection === "asc"
                        ? <ArrowUp className="w-3.5 h-3.5" />
                        : <ArrowDown className="w-3.5 h-3.5" />}
                    </span>
                  )}
                </th>
              ))}
            </tr>
          </thead>

          <tbody
            className="bg-white dark:bg-blue-900/10 divide-y divide-blue-200 dark:divide-blue-800"
          >
            {paginatedData.map((row, rowIndex) => {
              const absoluteIndex = (safePage - 1) * rowsPerPage + rowIndex;
              return (
                <tr
                  key={row._id || row.id || absoluteIndex}
                  onClick={() => onRowClick && onRowClick(row)}
                  className="border-b border-gray-100 dark:border-slate-700 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer group"
                >
                  {showCheckbox && (
                    <td className="p-1">
                      <input
                        type="checkbox"
                        checked={selectedRows.includes(absoluteIndex)}
                        onChange={(e) => {
                          e.stopPropagation();
                          handleRowSelect(absoluteIndex);
                        }}
                        aria-label={`Seleccionar fila ${absoluteIndex + 1}`}
                        className="w-5 h-5 accent-blue-600 cursor-pointe"
                      />
                    </td>
                  )}
                  {columns.map((column, colIndex) => (
                    <td
                      key={`${absoluteIndex}-${column.key || colIndex}`}
                      className={`p-1 ${column.className || ""}`}
                    >
                      {column.render
                        ? column.render(row, absoluteIndex)
                        : row[column.key]}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* ── Footer paginación ───────────────────────────────────── */}
      <footer className="mt-2 flex flex-wrap items-center justify-between gap-2 pt-2 px-1">
        {/* Filas por página */}
        <div className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-100">
          <span>{"Mostrar"}</span>
          <select
            aria-label={"Mostrar"}
            value={rowsPerPage}
            onChange={(e) => {
              setRowsPerPage(Number(e.target.value));
              setCurrentPage(1);
            }}
            className="border border-gray-300 dark:border-gray-600 rounded-lg px-2 py-1 text-sm text-gray-700 dark:text-slate-200
             bg-white dark:bg-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-400  cursor-pointer"
 >
            {[5, 10, 20, 50, 100].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
          <span>{"por página"}</span>
        </div>

        {/* Info resultados */}
        <span className="text-sm text-gray-500 dark:text-gray-100">
          {(safePage - 1) * rowsPerPage + 1}–
          {Math.min(safePage * rowsPerPage, sortedData.length)} de{" "}
          {sortedData.length} {sortedData.length === 1 ? "resultado" : "resultados"}
        </span>

        {/* Botones página */}
        <div className="flex items-center gap-1">
          <button
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            disabled={safePage === 1}
            className="px-2 py-1 rounded-lg
                       text-gray-600 dark:text-gray-100
                       hover:bg-blue-50 dark:hover:bg-slate-700
                       hover:text-blue-600 dark:hover:text-blue-400
                       disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            aria-label={"Página anterior"}
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </button>

          {getPageNumbers().map((page, i) =>
            page === "..." ? (
              <span
                key={`dots-${i}`}
                className="px-2 text-gray-400 dark:text-slate-500 select-none"
              >
                …
              </span>
            ) : (
              <button
                key={page}
                onClick={() => setCurrentPage(page)}
                className={`w-8 h-8 rounded-lg text-sm font-medium transition-colors
                  ${
                    safePage === page
                      ? "bg-blue-600 text-white shadow"
                      : "text-gray-600 dark:text-slate-300 hover:bg-blue-50 dark:hover:bg-slate-700 hover:text-blue-600 dark:hover:text-blue-400"
                  }`}
              >
                {page}
              </button>
            ),
          )}

          <button
            onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
            disabled={safePage === totalPages}
            className="px-2 py-1 rounded-lg
                       text-gray-600 dark:text-slate-300
                       hover:bg-blue-50 dark:hover:bg-slate-700
                       hover:text-blue-600 dark:hover:text-blue-400
                       disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            aria-label={"Página siguiente"}
          >
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </footer>
    </div>
  );
}
