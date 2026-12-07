
import { useEffect, useState } from "react";
import "./App.css";

const API = "https://m8gqabmx06.execute-api.eu-north-1.amazonaws.com";

const statusList = [
  "Placed",
  "Accepted",
  "Picked",
  "Out for Delivery",
  "Delivered",
];

function App() {
  const [user, setUser] = useState(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [page, setPage] = useState("Dashboard");

  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [search, setSearch] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const [editingId, setEditingId] = useState(null);
  const [productId, setProductId] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [proofFile, setProofFile] = useState(null);
  const [proofName, setProofName] = useState("");
  const [proofKey, setProofKey] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  const role = user?.role;

  async function api(path, method = "GET", data = null) {
    const options = { method };

    if (data) {
      options.headers = { "Content-Type": "application/json" };
      options.body = JSON.stringify(data);
    }

    const response = await fetch(API + path, options);
    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.message || "Something went wrong");
    }

    return result;
  }

  // Login
  async function login(e) {
    e.preventDefault();
    setLoading(true);
    setMessage("");

    try {
      const result = await api("/login", "POST", {
        email: email.trim().toLowerCase(),
        password,
      });

      setUser(result.user);
      setEmail(result.user.email);
      setPage("Dashboard");
      setCurrentPage(1);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }

  function logout() {
    setUser(null);
    setPassword("");
    setOrders([]);
    setProducts([]);
    setSearch("");
    setCurrentPage(1);
    setPage("Dashboard");
    setMessage("");
  }

  // Load products and orders from AWS
  useEffect(() => {
    if (!user) return;

    async function loadProducts() {
      try {
        const result = await api("/products");
        setProducts(result.products || []);
      } catch (error) {
        setMessage(error.message);
      }
    }

    loadProducts();
  }, [user]);

  useEffect(() => {
    if (!user || page !== "Dashboard") return;

    async function loadOrders() {
      try {
        const params = new URLSearchParams({
          userId: user.userId,
          page: String(currentPage),
          search,
        });

        const result = await api("/orders?" + params.toString());

        setOrders(result.orders || []);
        setTotalPages(Math.max(result.totalPages || 1, 1));
      } catch (error) {
        setMessage(error.message);
      }
    }

    loadOrders();
  }, [user, page, currentPage, search]);

  function openAdd() {
    setEditingId(null);
    setProductId(products[0]?.productId || "");
    setQuantity(1);
    setProofFile(null);
    setProofName("");
    setProofKey("");
    setMessage("");
    setPage("Add/Edit");
  }

  function openEdit(order) {
    setEditingId(order.orderId);
    setProductId(order.productId);
    setQuantity(order.quantity);
    setProofFile(null);
    setProofName(order.proofName || "");
    setProofKey(order.proofKey || "");
    setMessage("");
    setPage("Add/Edit");
  }

  // Validate ID proof
  function uploadProof(file) {
    if (!file) return;

    const validType =
      file.type === "application/pdf" ||
      file.type === "image/jpeg" ||
      file.name.toLowerCase().endsWith(".jpg") ||
      file.name.toLowerCase().endsWith(".jpeg");

    if (!validType) {
      setMessage("Only PDF and JPG files are allowed.");
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      setMessage("File size must not exceed 2 MB.");
      return;
    }

    setProofFile(file);
    setProofName(file.name);
    setMessage("");
  }

  // Upload ID proof to S3
  async function sendProof() {
    if (!proofFile) return { proofName, proofKey };

    const base64 = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(",")[1]);
      reader.onerror = reject;
      reader.readAsDataURL(proofFile);
    });

    const result = await api("/id-proof", "POST", {
      userId: user.userId,
      fileName: proofFile.name,
      contentType:
        proofFile.type || "image/jpeg",
      fileBase64: base64,
    });

    return {
      proofName: proofFile.name,
      proofKey: result.fileKey,
    };
  }

  // Create or edit an order
  async function saveOrder(e) {
    e.preventDefault();
    setLoading(true);
    setMessage("");

    try {
      if (!productId || quantity < 1) {
        throw new Error("Please enter valid order details.");
      }

      const proof = await sendProof();

      if (editingId) {
        await api("/orders/" + editingId, "PUT", {
          userId: user.userId,
          quantity,
          proofName: proof.proofName,
        });
      } else {
        await api("/orders", "POST", {
          customerId: user.userId,
          productId,
          quantity,
          proofName: proof.proofName,
          proofKey: proof.proofKey,
        });
      }

      setPage("Dashboard");
      setEditingId(null);
      setCurrentPage(1);
      setProofFile(null);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }

  // Store accepts and assigns one rider
  async function acceptOrder(orderId) {
    const riderId = window.prompt("Enter rider ID:", "R001");

    if (!riderId) return;

    try {
      await api("/orders/" + orderId, "PATCH", {
        userId: user.userId,
        status: "Accepted",
        riderId: riderId.trim(),
      });

      setMessage("Order accepted and rider assigned.");
      setCurrentPage(1);
    } catch (error) {
      setMessage(error.message);
    }
  }

  // Rider updates delivery status
  async function updateStatus(order) {
    const index = statusList.indexOf(order.status);
    if (index < 1 || index >= statusList.length - 1) return;

    try {
      await api("/orders/" + order.orderId, "PATCH", {
        userId: user.userId,
        status: statusList[index + 1],
      });

      setMessage("Order status updated.");
      setCurrentPage(1);
    } catch (error) {
      setMessage(error.message);
    }
  }

  // Cancel or delete an order
  async function cancelOrder(order) {
    if (!window.confirm("Are you sure you want to cancel this order?")) {
      return;
    }

    try {
      await api(
        "/orders/" + order.orderId + "?userId=" + user.userId,
        "DELETE"
      );

      setMessage("Order cancelled.");
      setCurrentPage(1);
    } catch (error) {
      setMessage(error.message);
    }
  }

  // Admin URL protection
  if (
    user &&
    window.location.pathname === "/admin" &&
    role !== "Admin"
  ) {
    return (
      <div className="access-denied">
        <h1>Access Denied</h1>
        <p>You do not have permission to access this page.</p>
        <button
          onClick={() => {
            window.history.pushState({}, "", "/");
            setPage("Dashboard");
          }}
        >
          Back to Dashboard
        </button>
      </div>
    );
  }

  // Login page
  if (!user) {
    return (
      <div className="login-page">
        <form className="login-card" onSubmit={login}>
          <h1>QuickKart</h1>
          <p>10-minute grocery delivery</p>

          <label>Email</label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Enter email"
            required
          />

          <label>Password</label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter password"
            required
          />

          {message && <p className="message">{message}</p>}

          <button type="submit" disabled={loading}>
            {loading ? "Logging in..." : "Login"}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="app">
      <header className="header">
        <h1>QuickKart</h1>
        <div>
          <span>{role}</span>
          <button className="logout" onClick={logout}>
            Logout
          </button>
        </div>
      </header>

      <main className="container">
        {page === "Dashboard" && (
          <>
            <div className="page-title">
              <div>
                <h2>Order Dashboard</h2>
                <p>Manage grocery orders and deliveries.</p>
              </div>

              {role === "Customer" && (
                <button onClick={openAdd}>Place Order</button>
              )}
            </div>

            {role === "Customer" && (
              <p>Welcome, {user.email}</p>
            )}

            <input
              className="search"
              placeholder="Search by order ID, product or status"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setCurrentPage(1);
              }}
            />

            {message && <p className="message">{message}</p>}

            {orders.length === 0 && (
              <p className="empty">No orders found.</p>
            )}

            {orders.map((order) => (
              <section className="order-card" key={order.orderId}>
                <div>
                  <h3>Order #{order.orderId}</h3>
                  <p>Customer: {order.customerEmail}</p>
                  <p>
                    Product: {order.productName} × {order.quantity}
                  </p>
                  <p>
                    Rider: {order.riderEmail || "Not assigned"}
                  </p>
                  <p>
                    Status: <strong>{order.status}</strong>
                  </p>
                  {order.proofName && (
                    <p>ID Proof: {order.proofName}</p>
                  )}
                </div>

                <div className="actions">
                  {role === "Store" && order.status === "Placed" && (
                    <button onClick={() => acceptOrder(order.orderId)}>
                      Accept Order & Assign Rider
                    </button>
                  )}

                  {role === "Rider" &&
                    order.riderId === user.userId &&
                    order.status !== "Delivered" && (
                      <button onClick={() => updateStatus(order)}>
                        Next Status
                      </button>
                  )}

                  {role === "Customer" &&
                    order.status === "Placed" && (
                      <>
                        <button onClick={() => openEdit(order)}>
                          Edit
                        </button>
                        <button
                          className="cancel"
                          onClick={() => cancelOrder(order)}
                        >
                          Cancel Order
                        </button>
                      </>
                  )}

                  {role === "Customer" &&
                    ["Accepted"].includes(order.status) && (
                      <button
                        className="cancel"
                        onClick={() => cancelOrder(order)}
                      >
                        Cancel Order
                      </button>
                  )}

                  {role === "Admin" && (
                    <button
                      className="cancel"
                      onClick={() => cancelOrder(order)}
                    >
                      Delete
                    </button>
                  )}
                </div>
              </section>
            ))}

            <div className="pagination">
              <button
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage(currentPage - 1)}
              >
                Previous
              </button>

              <span>
                Page {currentPage} of {totalPages}
              </span>

              <button
                disabled={currentPage >= totalPages}
                onClick={() => setCurrentPage(currentPage + 1)}
              >
                Next
              </button>
            </div>
          </>
        )}

        {page === "Add/Edit" && (
          <section className="form-card">
            <h2>{editingId ? "Edit Order" : "Place Grocery Order"}</h2>

            <form onSubmit={saveOrder}>
              <label>Product</label>
              <select
                value={productId}
                onChange={(e) => setProductId(e.target.value)}
                required
                disabled={Boolean(editingId)}
              >
                {products.map((product) => (
                  <option
                    key={product.productId}
                    value={product.productId}
                    disabled={Number(product.stock) === 0}
                  >
                    {product.name} — ₹{product.price} — Stock: {product.stock}
                    {Number(product.stock) === 0 ? " (Out of Stock)" : ""}
                  </option>
                ))}
              </select>

              <label>Quantity</label>
              <input
                type="number"
                min="1"
                value={quantity}
                onChange={(e) => setQuantity(Number(e.target.value))}
                required
              />

              <label>ID Proof (PDF/JPG, maximum 2 MB)</label>
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg"
                onChange={(e) => uploadProof(e.target.files[0])}
              />

              {proofName && <p>Selected: {proofName}</p>}
              {message && <p className="message">{message}</p>}

              <button type="submit" disabled={loading}>
                {loading
                  ? "Please wait..."
                  : editingId
                    ? "Update Order"
                    : "Place Order"}
              </button>

              <button
                type="button"
                className="cancel"
                onClick={() => setPage("Dashboard")}
              >
                Back to Dashboard
              </button>
            </form>
          </section>
        )}
      </main>
    </div>
  );
}

export default App;
