require "test_helper"
require "net/http"

class ProductIdentificationServiceTest < ActiveSupport::TestCase
  setup do
    @previous_internal_token = ENV["SCRAPER_INTERNAL_TOKEN"]
    ENV["SCRAPER_INTERNAL_TOKEN"] = "test-internal-token"
  end

  teardown do
    ENV["SCRAPER_INTERNAL_TOKEN"] = @previous_internal_token
  end

  test "should call the scraper identify endpoint and return product variants" do
    response = Net::HTTPOK.new("1.1", "200", "OK")
    identifiers = [
      { variante: "80ML", sku: "1699307" },
      { variante: "50ML", sku: "1699308" }
    ]
    response.define_singleton_method(:body) { { identifiers: identifiers }.to_json }
    http = Object.new
    request = nil
    http.define_singleton_method(:use_ssl=) { |_value| }
    http.define_singleton_method(:open_timeout=) { |_value| }
    http.define_singleton_method(:read_timeout=) { |_value| }
    http.define_singleton_method(:request) do |sent_request|
      request = sent_request
      response
    end
    original_http_new = Net::HTTP.method(:new)
    previous_url = ENV["SCRAPER_IDENTIFIER_URL"]
    ENV["SCRAPER_IDENTIFIER_URL"] = "http://verifier.test:4000/identify"
    Net::HTTP.singleton_class.define_method(:new) { |_host, _port| http }

    begin
      result = ProductIdentificationService.identify(
        provider_id: 1,
        product_url: "https://www.amazon.es/dp/ABC123"
      )
    ensure
      Net::HTTP.singleton_class.define_method(:new, original_http_new)
      ENV["SCRAPER_IDENTIFIER_URL"] = previous_url
    end

    assert_equal(
      [
        { "variante" => "80ML", "sku" => "1699307" },
        { "variante" => "50ML", "sku" => "1699308" }
      ],
      result
    )
    assert_equal "/identify", request.path
    assert_equal "Bearer test-internal-token", request["Authorization"]
    assert_equal(
      { "provider_id" => 1, "product_url" => "https://www.amazon.es/dp/ABC123" },
      JSON.parse(request.body)
    )
  end

  test "should reject a malformed variants response" do
    response = Net::HTTPOK.new("1.1", "200", "OK")
    response.define_singleton_method(:body) do
      { identifiers: [ { variante: "80ML", sku: "" } ] }.to_json
    end
    http = Object.new
    http.define_singleton_method(:use_ssl=) { |_value| }
    http.define_singleton_method(:open_timeout=) { |_value| }
    http.define_singleton_method(:read_timeout=) { |_value| }
    http.define_singleton_method(:request) { |_request| response }
    original_http_new = Net::HTTP.method(:new)
    previous_url = ENV["SCRAPER_IDENTIFIER_URL"]
    ENV["SCRAPER_IDENTIFIER_URL"] = "http://verifier.test:4000/identify"
    Net::HTTP.singleton_class.define_method(:new) { |_host, _port| http }

    begin
      assert_raises(ProductIdentificationService::IdentificationError) do
        ProductIdentificationService.identify(
          provider_id: 1,
          product_url: "https://www.amazon.es/dp/ABC123"
        )
      end
    ensure
      Net::HTTP.singleton_class.define_method(:new, original_http_new)
      ENV["SCRAPER_IDENTIFIER_URL"] = previous_url
    end
  end

  test "should map scraper identifier timeouts to the identification timeout error" do
    response = Net::HTTPGatewayTimeout.new("1.1", "504", "Gateway Timeout")
    response.define_singleton_method(:body) { { error: "identifier_timeout" }.to_json }
    http = Object.new
    http.define_singleton_method(:use_ssl=) { |_value| }
    http.define_singleton_method(:open_timeout=) { |_value| }
    http.define_singleton_method(:read_timeout=) { |_value| }
    http.define_singleton_method(:request) { |_request| response }
    original_http_new = Net::HTTP.method(:new)
    previous_url = ENV["SCRAPER_IDENTIFIER_URL"]
    ENV["SCRAPER_IDENTIFIER_URL"] = "http://verifier.test:4000/identify"
    Net::HTTP.singleton_class.define_method(:new) { |_host, _port| http }

    begin
      error = assert_raises(ProductIdentificationService::IdentificationError) do
        ProductIdentificationService.identify(
          provider_id: 1,
          product_url: "https://www.amazon.es/dp/ABC123"
        )
      end
      assert_equal "identification_timeout", error.code
    ensure
      Net::HTTP.singleton_class.define_method(:new, original_http_new)
      ENV["SCRAPER_IDENTIFIER_URL"] = previous_url
    end
  end
end
