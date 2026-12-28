require "test_helper"

class CatalogsControllerTest < ActionDispatch::IntegrationTest
  setup do
    @user = User.create!(email: "catalogs.user.#{SecureRandom.uuid}@example.com", password: "123456")
    post user_session_url, params: { user: { email: @user.email, password: "123456" } }, as: :json
    @auth_headers = { "Authorization" => "Bearer #{response.parsed_body.fetch("token")}" }
  end

  test "category index includes product counts" do
    category = Category.create!(name: "Products count category")
    Product.create!(name: "Counted product", category: category)

    get categories_url, headers: @auth_headers, as: :json

    assert_response :success
    payload = response.parsed_body.find { |item| item.fetch("id") == category.id }
    assert_equal 1, payload.fetch("product_count")
  end

  test "catalog index searches and paginates results on the server" do
    Brand.create!(name: "Acme Alpha")
    expected = Brand.create!(name: "Acme Beta")
    Brand.create!(name: "Other Brand")

    get "/brands", params: { filter: "acme", page: 2, per_page: 1 }, headers: @auth_headers

    assert_response :success
    body = response.parsed_body
    assert_equal [ expected.id ], body.fetch("items").map { |item| item.fetch("id") }
    assert_equal 2, body.dig("pagination", "total_count")
    assert_equal 2, body.dig("pagination", "total_pages")
    assert_equal 2, body.dig("pagination", "page")
  end

  test "paginated category results retain product counts" do
    category = Category.create!(name: "Filtered category")
    Product.create!(name: "Category product", category: category)

    get "/categories", params: { filter: "filtered", per_page: 10 }, headers: @auth_headers

    assert_response :success
    assert_equal 1, response.parsed_body.fetch("items").first.fetch("product_count")
  end

  test "catalog index keeps the array response when no list parameters are sent" do
    Brand.create!(name: "Legacy response brand")

    get brands_url, headers: @auth_headers, as: :json

    assert_response :success
    assert_kind_of Array, response.parsed_body
  end

  test "catalog index can return the most used brands first" do
    used_brand = Brand.create!(name: "Most popular brand")
    Brand.create!(name: "Unused brand")
    2.times { |index| Product.create!(name: "Popular brand product #{index}", brand: used_brand) }

    get "/brands", params: { sort: "popular", page: 1, per_page: 1 }, headers: @auth_headers

    assert_response :success
    body = response.parsed_body
    assert_equal used_brand.id, body.fetch("items").first.fetch("id")
    assert_equal 2, body.fetch("items").first.fetch("product_count")
    assert_equal Brand.count, body.dig("pagination", "total_count")
  end

  test "catalog index rejects invalid pagination and unsupported parameters" do
    get "/brands", params: { page: 0 }, headers: @auth_headers

    assert_response :bad_request
    assert_equal "invalid pagination or filter parameters", response.parsed_body.fetch("error")

    get "/brands", params: { order: "desc" }, headers: @auth_headers

    assert_response :bad_request
    assert_equal "unsupported parameter", response.parsed_body.fetch("error")
  end
end
