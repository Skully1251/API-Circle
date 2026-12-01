export default function Footer() {
  return (
    <footer className="footer">
      <div className="container footer-inner">
        <span>
          &copy; {new Date().getFullYear()} API Circle. Built on a distributed
          PERN microservice architecture.
        </span>
        <span>Gateway &bull; Auth &bull; Catalog &bull; Subscriptions &bull; Analytics</span>
      </div>
    </footer>
  );
}
